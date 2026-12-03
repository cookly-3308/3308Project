
 // *****************************************************
 // Section 1: Import Dependencies
 // *****************************************************

const express = require('express');
const app = express();
const handlebars = require('express-handlebars');
const path = require('path');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const { db } = require('./db');
const { getRegistrationError } = require('./validateRegistration');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const convertHeic = require('heic-convert');
const { GoogleGenAI } = require('@google/genai');

// *****************************************************
// Section 2: App Settings
// *****************************************************

const hbs = handlebars.create({
  extname: 'hbs',
  layoutsDir: __dirname + '/views/layouts',
  partialsDir: __dirname + '/views/partials',
});

app.engine('hbs', hbs.engine);
app.set('view engine', 'hbs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'resources')));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Store uploaded photos outside public resources.
const uploadDir =
  process.env.UPLOAD_DIR ||
  path.join(__dirname, '..', 'uploads');

fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 15 * 1024 * 1024,
    files: 5,
  },
});

// Separate upload configuration for Gemini ingredient recognition
const aiUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (req, file, callback) => {
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/webp',
    ];

    if (!allowedTypes.includes(file.mimetype)) {
      return callback(
        new Error('Only JPG, PNG, and WebP images are allowed.')
      );
    }

    callback(null, true);
  },
});

// Session configuration
app.use(
  session({
    secret: process.env.SESSION_SECRET,
    saveUninitialized: false,
    resave: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 1000 * 60 * 60 * 24,
    },
  })
);

// *****************************************************
// Section 3: Public Routes
// *****************************************************

app.get('/welcome', (req, res) => {
  res.json({
    status: 'success',
    message: 'Welcome!',
  });
});

app.get('/', (req, res) => {
  res.redirect('/home');
});

// *****************************************************
// Registration
// *****************************************************

app.get('/register', (req, res) => {
  res.render('pages/register', {
    layout: 'cookly',
  });
});

app.post('/register', async (req, res) => {
  const wantsJson = req.get('Accept') === 'application/json';
  const username = req.body.username;
  const password = req.body.password;
  const email = req.body.email;
  const confirmPassword = req.body.confirmPassword;

  const registrationError = getRegistrationError({ username, password, email, confirmPassword });

  if (registrationError) {
    if (wantsJson) {
      return res.status(400).json({ message: registrationError });
    }
    return res.status(400).render('pages/register', {
      layout: 'cookly',
      message: registrationError,
      error: true,
      username: username,
      email: email,
    });
  }

  try {
    const hash = await bcrypt.hash(password, 10);

    await db.none(
      `INSERT INTO users
       (username, password_hash, email)
       VALUES ($1, $2, $3)`,
      [
        username.trim(),
        hash,
        email ? email.toLowerCase().trim() : null,
      ]
    );

    if (wantsJson) {
      return res.status(201).json({ message: 'Account created successfully!' });
    }

    res.redirect('/login');
  } catch (err) {
    console.error('Registration error:', err.code);

    if (err.code === '23505') {
      let message = 'Username or email is already taken';

      if (err.constraint === 'users_username_key') {
        message = 'This username is already taken.';
      } else if (err.constraint === 'users_email_key') {
        message = 'This email is already registered.';
      }
      if (wantsJson) {
        return res.status(400).json({ message: message });
      }
      return res.status(400).render('pages/register', {
        layout: 'cookly',
        message: message,
        error: true,
        username: username,
        email: email,
      });
    }

    if (wantsJson) {
      return res.status(500).json({ message: 'Registration failed' });
    }

    res.status(500).render('pages/register', {
      layout: 'cookly',
      message: 'Registration failed',
      error: true,
      username: username,
      email: email,
    });
  }
});

// *****************************************************
// Login
// *****************************************************

app.get('/login', (req, res) => {
  res.render('pages/login', {
    layout: 'cookly',
  });
});

app.post('/login', async (req, res) => {
  const username = req.body.username;
  const password = req.body.password;

  try {
    const user = await db.oneOrNone(
      'SELECT * FROM users WHERE username = $1',
      [username ? username.trim() : '']
    );

    if (
      !user ||
      !(await bcrypt.compare(
        password || '',
        user.password_hash
      ))
    ) {
      return res.status(400).render('pages/login', {
        layout: 'cookly',
        message: 'Incorrect username or password',
        error: true,
      });
    }

    req.session.regenerate(err => {
      if (err) {
        return res.status(500).render('pages/login', {
          layout: 'cookly',
          message: 'Login failed',
          error: true,
        });
      }

      req.session.user = {
        user_id: user.user_id,
        username: user.username,
      };

      req.session.save(err => {
        if (err) {
          return res.status(500).render('pages/login', {
            layout: 'cookly',
            message: 'Login failed',
            error: true,
          });
        }

        res.redirect('/home');
      });
    });
  } catch (err) {
    console.error(err);

    res.status(500).render('pages/login', {
      layout: 'cookly',
      message: 'Login failed',
      error: true,
    });
  }
});

// *****************************************************
// Section 4: Authentication Middleware
// *****************************************************

const auth = (req, res, next) => {
  // Development-only preview bypass.
  // Only allows viewing frontend pages and recipe details.
  // It does not create a fake authenticated user.

  const devBypass =
    process.env.NODE_ENV === 'development' &&
    process.env.DEV_BYPASS_AUTH === 'true';

  const previewPages = [
    '/home',
    '/pantry',
    '/recipes',
  ];

  const isRecipeDetails =
    /^\/recipes\/\d+$/.test(req.path);

  if (
    devBypass &&
    req.method === 'GET' &&
    (
      previewPages.includes(req.path) ||
      isRecipeDetails
    )
  ) {
    return next();
  }

  // Normal authentication
  if (!req.session.user) {
    return res.redirect('/login');
  }

  next();
};

app.use(auth);

// *****************************************************
// Section 5: Home Page
// *****************************************************

app.get('/home', (req, res) => {
  res.render('pages/home', {
    layout: 'cookly',
    username: req.session.user?.username || 'Test User',
    showSidebar: true,
    activeHome: true,
  });
});

// *****************************************************
// About Cookly Page
// *****************************************************

app.get('/about', (req, res) => {
    res.render('pages/about', {
        layout: 'cookly',
        showSidebar: true,
        activeAbout: true,
    });
});

// *****************************************************
// Section 6: Pantry Page
// *****************************************************

app.get('/pantry', async (req, res) => {
  let ingredients = [];

  try {
    if (req.session.user) {
      ingredients = await db.any(
        `SELECT i.name, ui.quantity, ui.unit
           FROM user_ingredients ui
           JOIN ingredients i ON i.ingredient_id = ui.ingredient_id
          WHERE ui.user_id = $1
          ORDER BY i.name`,
        [req.session.user.user_id]
      );
    }
  } catch (error) {
    console.error('Failed to load pantry:', error.message);
  }

  res.render('pages/pantry', {
    layout: 'cookly',
    username: req.session.user?.username || 'Test User',
    showSidebar: true,
    activePantry: true,
    ingredients,
  });
});

const ALLOWED_UNITS = ['pieces', 'cups', 'pounds', 'gallons', 'ounces'];

app.post('/api/pantry/ingredients', async (req, res) => {
  if (!req.session.user) {
    return res.status(401).json({ error: 'Please log in to save ingredients.' });
  }

  const items = req.body.ingredients;

  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'No ingredients provided.' });
  }

  const cleaned = [];
  for (const item of items) {
    const name = String(item?.name || '').trim().toLowerCase();
    const quantity = Number(item?.quantity);
    const unit = String(item?.unit || '');

    if (!name || name.length > 100 ||
        !Number.isFinite(quantity) || quantity <= 0 ||
        !ALLOWED_UNITS.includes(unit)) {
      return res.status(400).json({ error: 'Invalid ingredient data.' });
    }
    cleaned.push({ name, quantity, unit });
  }

  try {
    const saved = await db.tx(async t => {
      const rows = [];
      for (const { name, quantity, unit } of cleaned) {
        const ingredient = await t.one(
          `INSERT INTO ingredients (name)
           VALUES ($1)
           ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
           RETURNING ingredient_id`,
          [name]
        );

        await t.none(
          `INSERT INTO user_ingredients (user_id, ingredient_id, quantity, unit)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, ingredient_id)
           DO UPDATE SET quantity = EXCLUDED.quantity,
                         unit = EXCLUDED.unit,
                         detected_at = CURRENT_TIMESTAMP`,
          [req.session.user.user_id, ingredient.ingredient_id, quantity, unit]
        );

        rows.push({ name, quantity, unit });
      }
      return rows;
    });

    res.status(201).json({ ingredients: saved });
  } catch (error) {
    console.error('Failed to save ingredients:', error.message);
    res.status(500).json({ error: 'Could not save ingredients.' });
  }
});

// AI Ingredient Recognition
app.post('/api/pantry/analyze', (req, res) => {

  // Handle image uploads and validation errors
  aiUpload.single('photo')(req, res, async (uploadError) => {
    if (uploadError) {
      return res.status(400).json({
        error: uploadError.message,
      });
    }

    // Make sure a photo was uploaded
    if (!req.file) {
      return res.status(400).json({
        error: 'Please upload a fridge photo.',
      });
    }

    // Verify the actual image format using file signatures
    const buffer = req.file.buffer;
    const isJpeg = buffer.length >= 3 &&
      buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));

    const isPng = buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
      );

    const isWebp = buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP';

    const detectedType = isJpeg ? 'image/jpeg'
      : isPng ? 'image/png'
      : isWebp ? 'image/webp'
      : null;

    if (!detectedType || detectedType !== req.file.mimetype) {
      return res.status(400).json({
        error: 'Invalid image format.',
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(503).json({
        error: 'Gemini API is not configured.',
      });
    }

    try {
      const ai = new GoogleGenAI({
        apiKey: process.env.GEMINI_API_KEY,
      });

      // Ask Gemini to identify visible food ingredients
      const startTime = Date.now();
      console.log('Sending image to Gemini...');
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-flash-lite',
        contents: [
          {
            text: `Identify the food ingredients visible in this refrigerator photo.

              Return a list of unique ingredient names.

              Rules:
              - Include only ingredients you can reasonably identify.
              - Do not invent ingredients that are not visible.
              - Use simple names such as "Milk", "Eggs", or "Tomatoes".
              - Do not guess quantities or expiration dates.
              - If nothing recognizable is visible, return an empty list.`,
          },
          {
            inlineData: {
              mimeType: detectedType,
              data: buffer.toString('base64'),
            },
          },
        ],
        config: {
          httpOptions: {
            timeout: 90000,
            retryOptions: {
              attempts: 1
            }
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              ingredients: {
                type: 'ARRAY',
                items: {
                  type: 'STRING',
                },
              },
            },
            required: ['ingredients'],
          },
        },
      });

      console.log(
        `Gemini responded in ${((Date.now() - startTime) / 1000).toFixed(1)} seconds`
      );

      const result = JSON.parse(response.text);

      if (!Array.isArray(result.ingredients) ||
          !result.ingredients.every(name => typeof name === 'string')) {
        throw new Error('Unexpected Gemini response format');
      }

      return res.json({
        ingredients: result.ingredients,
      });

    } catch (error) {
      console.error('Gemini ingredient analysis failed:', error.message);

      return res.status(502).json({
        error: 'Unable to analyze the photo. Please try again.',
      });
    }
  });
});

// *****************************************************
// Section 7: Recipe Browser
// *****************************************************

// Retrieves recipes from PostgreSQL.
// Supports optional search by recipe name.
// Example: /recipes?q=chicken


app.get('/recipes', auth, async (req, res) => {
  const search = (req.query.q || '').trim();
  const pantryMode = req.query.pantry === '1';

  try {
    let recipes = [];
    let pantryEmpty = false;

    if (pantryMode) {
      // Use the authenticated user's ID, never a shared test ID.
      const userId =
        req.session.user?.user_id ??
        req.session.user?.userId ??
        req.session.user?.id ??
        req.session.user_id ??
        req.session.userId;

      if (!userId) {
        return res.status(401).render('pages/recipes', {
          layout: 'cookly',
          showSidebar: true,
          recipes: [],
          search,
          pantryMode,
          pantryError: 'Please log in to use your saved pantry.'
        });
      }

      const pantryCount = await db.one(
        `SELECT COUNT(*)::int AS count
         FROM user_ingredients
         WHERE user_id = $1`,
        [userId]
      );

      pantryEmpty = pantryCount.count === 0;

 
if (!pantryEmpty) {
  recipes = await db.any(
    `WITH pantry_names AS (
       SELECT DISTINCT
         regexp_replace(
           regexp_replace(
             regexp_replace(
               LOWER(TRIM(i.name)),
               'ies$', 'y'
             ),
             'oes$', 'o'
           ),
           's$', ''
         ) AS normalized_name
       FROM user_ingredients ui
       JOIN ingredients i
         ON i.ingredient_id = ui.ingredient_id
       WHERE ui.user_id = $1
     ),
     recipe_needs AS (
       SELECT
         ri.recipe_id,
         regexp_replace(
           regexp_replace(
             regexp_replace(
               LOWER(TRIM(ri.ingredient_name)),
               'ies$', 'y'
             ),
             'oes$', 'o'
           ),
           's$', ''
         ) AS normalized_name
       FROM recipe_ingredients ri
     )
     SELECT r.*
     FROM recipes r
     WHERE EXISTS (
       SELECT 1
       FROM recipe_needs rn
       WHERE rn.recipe_id = r.recipe_id
     )
     AND NOT EXISTS (
       SELECT 1
       FROM recipe_needs rn
       WHERE rn.recipe_id = r.recipe_id
         AND NOT EXISTS (
           SELECT 1
           FROM pantry_names pn
           WHERE pn.normalized_name = rn.normalized_name
         )
     )
     AND ($2 = '' OR r.name ILIKE '%' || $2 || '%')
     ORDER BY r.name`,
    [userId, search]
  );
}

    } else {
      // Existing Browse All Recipes behavior.
      recipes = await db.any(
        `SELECT *
         FROM recipes
         WHERE ($1 = '' OR name ILIKE '%' || $1 || '%')
         ORDER BY name`,
        [search]
      );
    }

    res.render('pages/recipes', {
      layout: 'cookly',
      showSidebar: true,
      recipes,
      search,
      pantryMode,
      pantryEmpty,
      noMatches: pantryMode && !pantryEmpty && recipes.length === 0
    });
  } catch (error) {
    console.error('Recipe browser error:', error);
    res.status(500).send('Unable to load recipes.');
  }
});


// *****************************************************
// Section 8: Individual Recipe Details
// *****************************************************

app.get('/recipes/:id', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(404).send('Recipe not found');
  }

  try {
    // Retrieve the requested recipe
    const recipe = await db.oneOrNone(
      `SELECT *
       FROM recipes
       WHERE recipe_id = $1`,
      [req.params.id]
    );

    if (!recipe) {
      return res.status(404).send(
        'Recipe not found'
      );
    }

    // Retrieve all ingredients for the recipe
    const ingredients = await db.any(
      `SELECT
          ingredient_name,
          quantity,
          unit
       FROM recipe_ingredients
       WHERE recipe_id = $1
       ORDER BY ingredient_name`,
      [req.params.id]
    );

    res.render('pages/recipe', {
      layout: 'cookly',
      showSidebar: true,
      activeRecipes: true,
      recipe,
      ingredients,
    });

  } catch (err) {
    console.error('Recipe details error:', err);

    res.status(500).send(
      'Unable to load recipe details.'
    );
  }
});

// *****************************************************
// Section 9: Fridge Photo Storage API
// *****************************************************

const imageTypes = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

// Upload up to five photos.
// Accepted field name: photos

app.post(
  '/photos',
  (req, res, next) => {
    upload.array('photos', 5)(req, res, err => {
      if (err) {
        return res.status(400).json({
          error: 'Upload up to 5 photos, 15 MB each',
        });
      }

      next();
    });
  },
  async (req, res) => {
    try {
      const files = req.files || [];

      if (files.length === 0) {
        return res.status(400).json({
          error: 'Choose at least one photo',
        });
      }

      // Validate image types
      for (const file of files) {
        const ext =
          path.extname(file.originalname).toLowerCase();

        const isHeic =
          ext === '.heic' ||
          ext === '.heif' ||
          file.mimetype === 'image/heic' ||
          file.mimetype === 'image/heif';

        if (!isHeic && !imageTypes[file.mimetype]) {
          return res.status(400).json({
            error: 'Photos must be HEIC, JPEG, PNG, or WebP',
          });
        }
      }

      const userId = req.session.user.user_id;
      const saved = [];

      for (const file of files) {
        const ext =
          path.extname(file.originalname).toLowerCase();

        const isHeic =
          ext === '.heic' ||
          ext === '.heif' ||
          file.mimetype === 'image/heic' ||
          file.mimetype === 'image/heif';

        let buffer = file.buffer;
        let mimeType = file.mimetype;

        // Convert HEIC/HEIF to JPEG
        if (isHeic) {
          try {
            buffer = Buffer.from(
              await convertHeic({
                buffer: file.buffer,
                format: 'JPEG',
                quality: 0.9,
              })
            );
          } catch (err) {
            console.error(err);

            return res.status(400).json({
              error: `Could not read ${file.originalname}`,
            });
          }

          mimeType = 'image/jpeg';
        }

        const fileName =
          `${userId}-${crypto.randomUUID()}` +
          imageTypes[mimeType];

        await fs.promises.writeFile(
          path.join(uploadDir, fileName),
          buffer
        );

        const photo = await db.one(
          `INSERT INTO user_photos
             (user_id, image_path, mime_type)
           VALUES ($1, $2, $3)
           RETURNING
             photo_id,
             mime_type,
             status,
             uploaded_at`,
          [userId, fileName, mimeType]
        );

        saved.push(photo);
      }

      res.status(201).json({
        photos: saved,
      });

    } catch (err) {
      console.error('Photo upload error:', err);

      res.status(500).json({
        error: 'Unable to upload photos',
      });
    }
  }
);

// *****************************************************
// Section 10: List User Photos
// *****************************************************

app.get('/photos', async (req, res) => {
  try {
    const photos = await db.any(
      `SELECT
          photo_id,
          mime_type,
          status,
          uploaded_at,
          processed_at
       FROM user_photos
       WHERE user_id = $1
       ORDER BY uploaded_at DESC`,
      [req.session.user.user_id]
    );

    res.json({ photos });

  } catch (err) {
    console.error('Photo listing error:', err);

    res.status(500).json({
      error: 'Unable to retrieve photos',
    });
  }
});

// *****************************************************
// Section 11: Retrieve User Photo
// *****************************************************

app.get('/photos/:id', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(404).json({
      error: 'Photo not found',
    });
  }

  try {
    const photo = await db.oneOrNone(
      `SELECT image_path, mime_type
       FROM user_photos
       WHERE photo_id = $1
         AND user_id = $2`,
      [
        req.params.id,
        req.session.user.user_id,
      ]
    );

    if (!photo) {
      return res.status(404).json({
        error: 'Photo not found',
      });
    }

    res.type(photo.mime_type);

    res.sendFile(
      path.join(uploadDir, photo.image_path)
    );

  } catch (err) {
    console.error('Photo retrieval error:', err);

    res.status(500).json({
      error: 'Unable to retrieve photo',
    });
  }
});

// *****************************************************
// Section 12: Delete User Photo
// *****************************************************

app.delete('/photos/:id', async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) {
    return res.status(404).json({
      error: 'Photo not found',
    });
  }

  try {
    const photo = await db.oneOrNone(
      `DELETE FROM user_photos
       WHERE photo_id = $1
         AND user_id = $2
       RETURNING image_path`,
      [
        req.params.id,
        req.session.user.user_id,
      ]
    );

    if (!photo) {
      return res.status(404).json({
        error: 'Photo not found',
      });
    }

    await fs.promises.rm(
      path.join(uploadDir, photo.image_path),
      { force: true }
    );

    res.json({
      deleted: Number(req.params.id),
    });

  } catch (err) {
    console.error('Photo deletion error:', err);

    res.status(500).json({
      error: 'Unable to delete photo',
    });
  }
});

// *****************************************************
// Section 13: Logout
// *****************************************************

app.get('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.redirect('/login');
  });
});

// *****************************************************
// Section 14: Export Application
// *****************************************************

module.exports = app;

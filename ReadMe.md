# Cookly

## Application Description
Cookly is an AI-powered recipe generator that helps users figure out what to cook with the food they already have. Users upload a photo of the inside of their fridge (JPG, PNG, or WebP), and the app uses AI to identify the ingredients and suggest recipes they can make with them. Users can also add pantry ingredients by hand, and their pantry is saved to their account so it's there the next time they log in.

## Contributors
- Brayden Hogue
- Ben Jacob
- Jacob Gauthier
- Zachary Cassidy
- Mac Finigan
- Chris Paolilli

## Technology Stack
- **Backend:** Node.js, Express 5
- **Views:** Handlebars (express-handlebars)
- **Frontend:** Bootstrap 5.3, Lucide icons, vanilla JavaScript
- **Database:** PostgreSQL 14 (pg-promise)
- **AI:** Google Gemini (`@google/genai`) for ingredient recognition
- **Auth:** express-session, bcryptjs
- **Testing:** Mocha, Chai, chai-http
- **Containers:** Docker, Docker Compose

## Prerequisites
- [Docker Desktop](https://www.docker.com/products/docker-desktop/)
- A Google Gemini API key (optional; only needed for the fridge photo scan)

## Running the Application Locally
1. Go to the source folder:
   ```
   cd ProjectSourceCode
   ```
2. Create a `.env` file in `ProjectSourceCode`:
   ```
   POSTGRES_HOST=db
   POSTGRES_PORT=5432
   POSTGRES_USER=postgres
   POSTGRES_PASSWORD=change-me
   POSTGRES_DB=cookly_db
   SESSION_SECRET=change-me
   GEMINI_API_KEY=your-key-here
   ```
3. Start the app:
   ```
   docker compose up
   ```
4. Open http://localhost:3000, register an account, and log in.

To stop the app, run `docker compose down`. To also reset the database (deletes all accounts and pantry data), run `docker compose down -v`.

## Running Tests
1. From `ProjectSourceCode`, create the test environment file:
   ```
   cp .env.test.example .env.test
   ```
2. Run the test suite against a disposable test database:
   ```
   docker compose -f docker-compose.test.yaml up --abort-on-container-exit
   ```
3. Clean up afterwards:
   ```
   docker compose -f docker-compose.test.yaml down -v
   ```

## Deployed Application
Cookly is deployed on Render and can be accessed using the link below:

https://cookly-5otc.onrender.com

The application uses Render's free tier, so the initial load may take a minute.

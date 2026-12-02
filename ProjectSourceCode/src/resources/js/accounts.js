const password = document.getElementById('password');
const confirmPassword = document.getElementById('confirmPassword');
const passwordMatch = document.getElementById('passwordMatch');

function checkPasswordMatch() {
    if (confirmPassword.value === '') {
        passwordMatch.textContent = '';
        confirmPassword.setCustomValidity('');
    } else if (password.value === confirmPassword.value) {
        passwordMatch.textContent = 'Passwords match.';
        passwordMatch.className = 'form-text text-success';
        confirmPassword.setCustomValidity('');
    } else {
        passwordMatch.textContent = 'Passwords do not match.';
        passwordMatch.className = 'form-text text-danger';
        confirmPassword.setCustomValidity('Passwords do not match.');
    }
}

if (password && confirmPassword && passwordMatch) {
    password.addEventListener('input', checkPasswordMatch);
    confirmPassword.addEventListener('input', checkPasswordMatch);
    checkPasswordMatch();
}

const passwordToggles = document.querySelectorAll('[data-password-toggle]');

passwordToggles.forEach(button => {
    button.addEventListener('click', () => {
        const input = document.getElementById(button.dataset.passwordToggle);

        if (!input) return;

        const isHidden = input.type === 'password';
        input.type = isHidden ? 'text' : 'password';
        button.innerHTML = isHidden
            ? '<i data-lucide="eye-off"></i>'
            : '<i data-lucide="eye"></i>';

        button.setAttribute('aria-label',
            isHidden ? 'Hide password' : 'Show password');

        lucide.createIcons();
    });
});

const registrationForm = document.getElementById('registrationForm');
const registrationError = document.getElementById('registrationError');

if (registrationForm && registrationError) {
    registrationForm.addEventListener('submit', async (event) => {
        event.preventDefault();

        const submitButton = registrationForm.querySelector('button[type="submit"]');
        submitButton.disabled = true;
        registrationError.classList.add('d-none');

        try {
            const response = await fetch('/register', {
                method: 'POST',
                headers: {
                    'Accept': 'application/json'
                },
                body: new URLSearchParams(new FormData(registrationForm))
            });

            const result = await response.json();

            if (response.status === 201) {
                registrationError.classList.remove('alert-danger', 'd-none');
                registrationError.classList.add('alert-success');
                registrationError.textContent = 'Account created successfully! Redirecting to login...';

                registrationForm.reset();
                passwordMatch.textContent = '';

                setTimeout(() => {
                    window.location.href = '/login';
                }, 1500);
            } else {
                registrationError.textContent = result.message || 'Registration failed.';
                registrationError.classList.remove('d-none');
            }
        } catch (error) {
            registrationError.textContent = 'Unable to complete registration. Please try again.';
            registrationError.classList.remove('d-none');
        } finally {
            if (!registrationError.classList.contains('alert-success')) {
                submitButton.disabled = false;
            }
        }
    });
}
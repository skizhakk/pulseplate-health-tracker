# PulsePlate Health Tracker

A static health tracking web app for weight, calories, activity, hydration, BMI, and Apple HealthKit bridge readiness.

## Run locally

Open `index.html` in a browser, or run a local static server:

```bash
python3 -m http.server 5173
```

Then visit:

```text
http://localhost:5173
```

## Deploy with GitHub Pages

This app is static and can be hosted directly from the repository root using GitHub Pages.

In GitHub:

1. Create a new repository.
2. Upload `index.html`, `styles.css`, `app.js`, `README.md`, and `.nojekyll`.
3. Go to **Settings > Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select the `main` branch and `/root` folder.
6. Save, then open the GitHub Pages URL after deployment finishes.

## Note on Apple Health

Apple Health data cannot be accessed from a normal browser page. Real Apple Health syncing requires packaging this web app inside an iOS app with HealthKit entitlement and a native bridge.

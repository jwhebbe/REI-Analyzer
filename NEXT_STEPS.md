# REI Analyzer — Exact Steps to Go Live

This tells you exactly what to install, where to go, and what to upload.
No ambiguity. Follow in order.

---

## WHAT YOU HAVE

After unzipping `rei-deploy.zip`, you have two folders:

```
rei-deploy/
├── frontend/          ← The website your users see
│   ├── index.html
│   ├── package.json
│   ├── vite.config.js
│   ├── public/
│   │   ├── manifest.json
│   │   └── sw.js
│   └── src/
│       ├── main.jsx
│       └── App.jsx    ← This is the main app (the artifact from Claude)
│
└── backend/           ← The API server (handles logins, data, PDFs)
    ├── .env
    ├── .env.example
    ├── requirements.txt
    ├── Dockerfile
    └── app/
        ├── main.py
        ├── config.py
        ├── database.py
        ├── models/
        ├── schemas/
        ├── services/
        ├── routers/
        └── utils/
```

---

## STEP 1: Install Tools on Your Computer

You need 4 things installed. All free.

### 1A. Install Node.js
- Go to: https://nodejs.org
- Click the big green "LTS" button
- Run the installer, click Next through everything
- Verify: open Terminal/Command Prompt, type `node --version`
  You should see something like `v20.x.x`

### 1B. Install Python
- Go to: https://www.python.org/downloads/
- Click "Download Python 3.12" (or latest)
- **IMPORTANT on Windows**: Check "Add Python to PATH" during install
- Verify: type `python --version` → should show `Python 3.12.x`

### 1C. Install VS Code
- Go to: https://code.visualstudio.com
- Download and install
- This is your code editor — where you make changes

### 1D. Install Git
- Go to: https://git-scm.com/downloads
- Download and install (defaults are fine)
- Verify: type `git --version`

---

## STEP 2: Run the App Locally (on Your Computer)

This lets you see and test everything before going live.

### 2A. Start the backend (API server)

Open Terminal. Navigate to the backend folder:

```bash
cd path/to/rei-deploy/backend
```

Create a virtual environment and install dependencies:

```bash
python -m venv venv
```

Activate it:
- **Mac/Linux**: `source venv/bin/activate`
- **Windows**: `venv\Scripts\activate`

Install packages:

```bash
pip install -r requirements.txt
```

Start the server:

```bash
uvicorn app.main:app --reload --port 8000
```

You should see:
```
INFO:     Uvicorn running on http://127.0.0.1:8000
```

Test it: open http://localhost:8000/docs in your browser.
You should see the Swagger API documentation page.

**Leave this terminal running.**

### 2B. Start the frontend (website)

Open a NEW terminal window. Navigate to the frontend folder:

```bash
cd path/to/rei-deploy/frontend
```

Install dependencies:

```bash
npm install
```

Start the dev server:

```bash
npm run dev
```

You should see:
```
  VITE v5.x.x  ready in xxx ms
  ➜  Local:   http://localhost:5173/
```

Open http://localhost:5173 in your browser.
**You should see the REI Analyzer login page.**

Click "Try demo without backend" to test, or register a real
account (it saves to the local SQLite database).

---

## STEP 3: Push Code to GitHub

GitHub stores your code and connects to Azure for auto-deployment.

### 3A. Create a GitHub account
- Go to: https://github.com
- Sign up (free)

### 3B. Create a repository
- Click the "+" in the top right → "New repository"
- Name: `rei-analyzer`
- Keep it Private
- Do NOT check "Add a README" (we already have files)
- Click "Create repository"

### 3C. Push your code

In Terminal, navigate to your rei-deploy folder:

```bash
cd path/to/rei-deploy

git init
git add .
git commit -m "Initial REI Analyzer platform"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/rei-analyzer.git
git push -u origin main
```

Replace YOUR_USERNAME with your actual GitHub username.
It will ask for your GitHub password (or personal access token).

**Your code is now on GitHub.**

---

## STEP 4: Deploy to Azure (Go Live)

### 4A. Create an Azure account
- Go to: https://azure.microsoft.com/free
- Sign up — you get $200 free credit for 30 days
- No charge until you upgrade

### 4B. Install Azure CLI
- Mac: `brew install azure-cli`
- Windows: Download from https://aka.ms/installazurecliwindows
- Verify: `az --version`

### 4C. Login to Azure

```bash
az login
```

A browser window opens. Sign in with your Azure account.

### 4D. Deploy the frontend

This creates a free static website on Azure:

```bash
cd path/to/rei-deploy/frontend

# Build the production version
npm run build

# Install the Azure Static Web Apps CLI
npm install -g @azure/static-web-apps-cli

# Deploy
swa deploy ./dist --deployment-token <YOUR_TOKEN>
```

**To get the deployment token:**
1. Go to https://portal.azure.com
2. Search "Static Web Apps" → Create
3. Choose your subscription and resource group (create one called "rei-rg")
4. Name: "rei-analyzer"
5. Plan: Free
6. Source: Other
7. Click Review + Create → Create
8. Once created, go to the resource → "Manage deployment token"
9. Copy the token and paste it in the command above

**Your frontend is now live at:** `https://rei-analyzer.azurestaticapps.net`

### 4E. Deploy the backend

```bash
cd path/to/rei-deploy/backend

# Create App Service and deploy in one command
az webapp up \
  --name rei-analyzer-api \
  --resource-group rei-rg \
  --runtime "PYTHON:3.11" \
  --sku F1
```

Then set the startup command:

```bash
az webapp config set \
  --name rei-analyzer-api \
  --resource-group rei-rg \
  --startup-file "gunicorn app.main:app -w 2 -k uvicorn.workers.UvicornWorker --bind 0.0.0.0:8000"
```

Set environment variables:

```bash
az webapp config appsettings set \
  --name rei-analyzer-api \
  --resource-group rei-rg \
  --settings \
    SECRET_KEY="$(openssl rand -hex 32)" \
    CORS_ORIGINS="https://rei-analyzer.azurestaticapps.net" \
    ENVIRONMENT="production" \
    SCM_DO_BUILD_DURING_DEPLOYMENT="true"
```

**Your API is now live at:** `https://rei-analyzer-api.azurewebsites.net`

### 4F. Connect frontend to backend

Open `frontend/src/App.jsx` in VS Code.

Find this line near the top:
```javascript
const API = "http://localhost:8000/api";
```

Change it to:
```javascript
const API = "https://rei-analyzer-api.azurewebsites.net/api";
```

Save the file, then rebuild and redeploy:

```bash
cd frontend
npm run build
swa deploy ./dist --deployment-token <YOUR_TOKEN>
```

**Your app is fully live.**

---

## STEP 5: Making Changes

### To edit the app design or features:

1. Open VS Code
2. Open the `rei-deploy` folder (File → Open Folder)
3. Edit `frontend/src/App.jsx` — this is the entire UI
4. Save — your local dev server auto-refreshes
5. When happy, deploy:

```bash
cd frontend
npm run build
swa deploy ./dist --deployment-token <YOUR_TOKEN>
```

### To edit the backend (API, database):

1. Edit files in `backend/app/`
2. The local server auto-reloads (if running with --reload)
3. When happy, deploy:

```bash
cd backend
az webapp up --name rei-analyzer-api --resource-group rei-rg
```

### To get AI help editing code:

- Install "GitHub Copilot" extension in VS Code (free tier available)
- Or come back to this Claude conversation with your change request

---

## SUMMARY CHEAT SHEET

| What                  | Where                                        |
|-----------------------|----------------------------------------------|
| Edit the UI           | `frontend/src/App.jsx` in VS Code            |
| Edit the API          | `backend/app/` in VS Code                    |
| Test locally          | `npm run dev` (frontend) + `uvicorn` (backend)|
| Deploy frontend       | `npm run build` then `swa deploy`            |
| Deploy backend        | `az webapp up`                               |
| View live site        | `https://rei-analyzer.azurestaticapps.net`   |
| View API docs         | `https://rei-analyzer-api.azurewebsites.net/docs` |
| Store code            | GitHub repo                                  |
| Monthly cost          | $0 (free tiers)                              |

---

## IF SOMETHING BREAKS

- **Frontend shows blank page**: Check browser console (F12) for errors.
  Usually means the API URL is wrong in App.jsx.
- **Backend returns 503**: Check `az webapp log tail --name rei-analyzer-api
  --resource-group rei-rg` for error details.
- **Can't log in**: Make sure CORS_ORIGINS includes your frontend URL.
- **Database issues**: The app defaults to SQLite. The file `rei_dev.db`
  is created automatically in the backend folder.

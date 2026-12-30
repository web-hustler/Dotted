# Dotted AWS Setup Guide (Student-Credit Friendly)

This guide walks you from zero to a live **AWS serverless backend** using:
- **Amazon Cognito** (designer login, free up to 50k users)
- **Amazon DynamoDB** (`PAY_PER_REQUEST`, **$0/month when idle**)
- **Amazon S3** (private bucket + short-lived presigned upload URLs)
- **API Gateway HTTP API + AWS Lambda** (Node.js 22, `arm64`)
- **Amazon SES** (approval one-time code emails)

All infrastructure is defined in [backend/template.yaml](file:///c:/Users/saumy/dotted/backend/template.yaml).

---

## Step 1: Set a billing safety alert (5 min, important)
1. Log in to the **AWS Console**.
2. Search for **Billing and Cost Management** -> **Budgets** -> **Create budget**.
3. Choose **Zero spend budget** or **$5/month monthly cost budget**.
4. Add your email so AWS notifies you immediately if anything ever goes above $0–$5.

## Step 2: Create an IAM user for CLI deployment
1. In AWS Console, search for **IAM** -> **Users** -> **Create user**.
2. Name it `dotted-dev` (do NOT enable console sign-in, CLI only).
3. Attach policy `AdministratorAccess` (for dev deployment only; we can tighten later).
4. Open the user -> **Security credentials** -> **Create access key** -> **Command Line Interface (CLI)**.
5. Copy the **Access Key ID** and **Secret Access Key** (never paste them into chat!).

## Step 3: Configure AWS CLI on your laptop
Open a **new** PowerShell window (so the newly installed `aws` command is on PATH) and run:
```powershell
aws --version
aws configure
```
Enter:
- **AWS Access Key ID:** paste yours
- **AWS Secret Access Key:** paste yours
- **Default region name:** `ap-south-1` *(Mumbai, or your closest AWS region)*
- **Default output format:** `json`

Verify it works:
```powershell
aws sts get-caller-identity
```

## Step 4: Install AWS SAM CLI (to deploy `template.yaml` in one command)
```powershell
winget install --id Amazon.SAM-CLI --exact
```
Open a new PowerShell window and verify:
```powershell
sam --version
```

## Step 5: Install backend dependencies & deploy
```powershell
cd c:\Users\saumy\dotted\backend
npm install
npm run typecheck
sam build
sam deploy --guided
```
Recommended answers during `sam deploy --guided`:
- **Stack Name:** `dotted-backend`
- **AWS Region:** `ap-south-1`
- **AllowedOrigin:** `http://127.0.0.1:5173` *(update to your real domain later)*
- **SesFromEmail:** leave blank for now *(fill in after Step 7)*
- **Confirm changes before deploy:** `Y`
- **Allow SAM CLI IAM role creation:** `Y`
- **Save arguments to configuration file:** `Y`

When it finishes, AWS prints 4 outputs:
- `ApiUrl`
- `CognitoUserPoolId`
- `CognitoClientId`
- `UploadsBucketName`

## Step 6: Add those outputs to `.env.local`
Create `c:\Users\saumy\dotted\.env.local`:
```env
VITE_AWS_REGION=ap-south-1
VITE_AWS_API_URL=paste_ApiUrl_here
VITE_AWS_USER_POOL_ID=paste_CognitoUserPoolId_here
VITE_AWS_USER_POOL_CLIENT_ID=paste_CognitoClientId_here
```

## Step 7: Verify an email in Amazon SES (for Approval OTPs)
1. Open **Amazon SES** in the AWS Console (same region `ap-south-1`).
2. **Identities** -> **Create identity** -> **Email address** -> enter your email -> click the verification link in your inbox.
3. Re-deploy with `SesFromEmail=your@email.com` (`sam deploy --parameter-overrides SesFromEmail=your@email.com`).

## Step 8: Store Gemini secrets in SSM (optional, when ready for AI)
```powershell
aws ssm put-parameter --name /dotted/GEMINI_API_KEY --type SecureString --value "YOUR_KEY"
aws ssm put-parameter --name /dotted/GEMINI_MODEL --type String --value "gemini-2.5-flash"
```

## Tear down anytime (stops all resources)
```powershell
cd c:\Users\saumy\dotted\backend
sam delete
```

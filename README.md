# IntervAI

IntervAI is a full-stack interview practice app. Candidates can build or analyze a resume, rehearse a timed HR or technical interview for a target role, and review feedback on each answer.

[Architecture](#system-architecture) · [Local setup](#installation-and-local-setup) · [Run the app](#running-the-project) · [API](#api-endpoint-overview) · [Limitations](#current-project-status-and-known-limitations)

## Project overview

**Problem.** A candidate can study common interview questions yet get little practice explaining their own experience under time pressure. Reviewing a resume separately from interview practice also makes it harder to identify which skills need a better explanation.

**Objective.** Give candidates a way to practice for a specific role and leave each session with concrete improvements to work on.

**Solution.** IntervAI uses a target role and optional resume analysis to generate questions. Candidates answer by typing, speaking or attaching code. The application saves their progress, evaluates each response and produces a report that pairs questions with answers and feedback.

## Implemented features

| Area | What a candidate can do |
| --- | --- |
| Account | Sign in with Google, restore a Redis-backed session after a refresh, view interview coins and sign out. |
| Resume builder | Enter contact details, summary, skills, experience, projects and education in six steps. Preview an ATS-oriented template and use the browser's **Save as PDF** option. |
| Resume analysis | Upload a text-based PDF and review an AI-generated score, suggested role, strengths, weaknesses, missing skills and recommendations. |
| Interview setup | Select HR or technical practice, enter a target role and optionally include a previously analyzed or newly uploaded resume. |
| Voice and video | Hear questions and feedback through browser speech synthesis alongside a prerecorded interviewer video. Use speech recognition for dictation and the camera for a local preview. |
| Timed answers | Type or dictate an answer, submit early or let the countdown submit it automatically. |
| Code editor | Attach JavaScript, Python, Java or C++ from Monaco Editor to an answer. The model reviews the submitted text. The app has no code execution engine. |
| Feedback and reports | Review individual answer scores and suggestions, an overall assessment and recommended improvements. Print the completed report or save it as a PDF. |

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, Vite, React Router, Redux Toolkit, React Redux, Axios, Tailwind CSS, Motion, React Icons |
| Interview and document UI | Monaco Editor, Web Speech API, MediaDevices, React Circular Progressbar, Recharts, react-to-print |
| Backend | Node.js ES modules, Express 5, express-http-proxy, cookie-parser, CORS, Morgan, dotenv |
| PDF processing | Multer and pdf-parse |
| Database | MongoDB and Mongoose for users, analyzed resumes and interviews |
| Authentication | Firebase Web SDK for Google sign-in, Firebase Admin SDK for ID token verification |
| Sessions and caching | Redis through ioredis |
| AI | LangChain.js, LangGraph.js and ChatGroq using `openai/gpt-oss-120b` |
| Development | npm, Nodemon, ESLint and Docker Compose for Redis |

## System architecture

The browser sends application requests to one Express gateway. The authentication service verifies a Firebase ID token, creates or retrieves the MongoDB user and stores a seven-day session in Redis. The browser receives a session cookie. For resume and interview requests, the gateway looks up that session and forwards the user's ID in `x-user-id`.

```mermaid
flowchart LR
    UI[React frontend] -->|Google sign-in| FB[Firebase Authentication]
    UI -->|HTTP with cookies| GW[API gateway]
    GW -->|Login, logout, coins| Auth[Authentication service]
    GW -->|Authenticated requests| Resume[Resume service]
    GW -->|Authenticated requests| Interview[Interview service]
    GW -->|Read session| Redis[(Redis)]
    Auth -->|Verify ID token| FB
    Auth -->|Manage sessions| Redis
    Resume -->|Cache analysis| Redis
    Auth -->|Users| DB[(MongoDB)]
    Resume -->|Resumes| DB
    Interview -->|Interviews and reports| DB
    Interview --> Graph[LangGraph.js]
    Graph -->|Interview agents| LC[LangChain.js]
    Resume -->|Resume agent| LC
    LC -->|ChatGroq| Groq[Groq LLM]
```

React holds the signed-in user and coin balance in application state. Redux holds the analyzed resume. MongoDB stores each interview's current question index, answers, feedback and final report. The three services read their own `MONGO_URL` settings.

## AI interview workflow

The [Node.js interview controller](backend/services/interview/controllers/interview.controller.js) invokes the [LangGraph.js workflow](backend/services/interview/graph/graph.js) once at creation and again for each answer. MongoDB carries progress between requests.

```mermaid
flowchart TD
    Setup[Choose role, interview type and optional resume] --> Generate[Interview agent generates questions]
    Generate --> Create[Save interview and set question index to zero]
    Create --> Ask[Display and speak current question]
    Ask --> Input[Collect text, transcript or attached code]
    Input --> Submit[Submit manually or on timeout]
    Submit --> Load[Load the user's interview and current question]
    Load --> Evaluate[Feedback agent evaluates the answer]
    Evaluate --> Update[Add answer and feedback to the question list]
    Update --> Last{Final question?}
    Last -->|No| Next[Save progress and return the next question]
    Next --> Ask
    Last -->|Yes| Summary[Summary agent reviews all answers and feedback]
    Summary --> Save[Save completed interview and report]
    Save --> Report[Display report and offer PDF printing]
```

- Both prompts request **six questions** up front. The application advances through the returned list. Technical prompts ask for four conceptual questions followed by two coding or practical tasks, depending on the role.
- The feedback agent scores correctness, clarity, relevance, detail, efficiency, communication, problem solving and creativity. It also returns an answer score, written feedback and suggested improvements.
- The final graph step includes the latest answer's feedback before generating the summary. The model assigns the overall score and identifies strengths, weaknesses and recommendations.
- Opening a saved interview URL restores its current question. Completed interviews redirect to their report.

## Resume analysis workflow

1. The scorer or interview setup sends a PDF as the multipart field `resume` through the gateway.
2. Multer writes a temporary file. `pdf-parse` extracts its text, which the [resume agent](backend/services/resume/agents/resume.agent.js) sends to Groq for structured analysis.
3. The [resume controller](backend/services/resume/controllers/resume.controller.js) parses the response, creates or updates one resume per user in MongoDB, caches the result in Redis and removes the temporary file on success.
4. Later reads check Redis first, then MongoDB. The frontend stores the analysis in Redux and can include it in interview setup.

The score is a model estimate. The analyzer relies on extractable PDF text and has no OCR step. The separate resume builder keeps drafts in browser memory.

## Project directory structure

```text
.
├── backend/
│   ├── docker-compose.yml          # Local Redis
│   ├── package.json                # Shared ioredis dependency
│   ├── gateway/
│   │   ├── index.js                # Route mounts and CORS
│   │   ├── middleware/isAuth.js    # Session lookup
│   │   └── utils/proxyWithHeaders.js
│   ├── shared/redis/redis.js
│   └── services/
│       ├── auth/                   # Firebase Admin, users and coins
│       ├── resume/                 # PDF upload, extraction and analysis
│       └── interview/
│           ├── agents/             # Questions, feedback and summary
│           ├── graph/              # State, nodes and conditional routing
│           ├── prompts/
│           ├── controllers/
│           ├── models/
│           └── routes/
└── frontend/IntervAI/
    ├── package.json
    └── src/
        ├── App.jsx                 # User state and protected routes
        ├── apis/                   # HTTP request helpers
        ├── assets/                 # Interviewer videos and images
        ├── components/
        │   ├── interview/
        │   └── resume/
        ├── pages/
        ├── redux/                  # Analyzed resume state
        └── utils/                  # Axios and Firebase clients
```

## Installation and local setup

### Prerequisites

- Node.js 22.13+ on the 22.x line or Node.js 24, with npm. These are compatible choices for the locked dependencies.
- A running local MongoDB instance or accessible hosted MongoDB databases.
- Docker with the Compose plugin for the included Redis setup, or an existing Redis instance.
- A Firebase project with Google sign-in, a registered web app and an Admin service account.
- A Groq API key with access to the configured model.
- A browser with speech recognition and synthesis support for voice features. Camera and microphone access require browser permission.

### Install dependencies

Run these commands from the project root. Each package has its own lockfile. The first command installs the Redis client used by the shared backend module.

```sh
npm ci --prefix backend
npm ci --prefix backend/gateway
npm ci --prefix backend/services/auth
npm ci --prefix backend/services/resume
npm ci --prefix backend/services/interview
npm ci --prefix frontend/IntervAI
```

### Configure the five environments

For a fresh checkout, copy each template to `.env` in the same directory. The following PowerShell commands skip existing local files.

```powershell
$directories = @(
    "backend/gateway",
    "backend/services/auth",
    "backend/services/resume",
    "backend/services/interview",
    "frontend/IntervAI"
)
foreach ($directory in $directories) {
    $target = Join-Path $directory ".env"
    if (-not (Test-Path -LiteralPath $target)) {
        Copy-Item -LiteralPath "$directory/.env.example" -Destination $target
    }
}
```

| Template | Variables |
| --- | --- |
| [Gateway](backend/gateway/.env.example) | `PORT`, `AUTH_SERVICE_URL`, `RESUME_SERVICE_URL`, `INTERVIEW_SERVICE_URL`, `REDIS_URL` |
| [Authentication](backend/services/auth/.env.example) | `PORT`, `MONGO_URL`, `REDIS_URL` |
| [Resume](backend/services/resume/.env.example) | `PORT`, `MONGO_URL`, `REDIS_URL`, `GROQ_API_KEY` |
| [Interview](backend/services/interview/.env.example) | `PORT`, `MONGO_URL`, `REDIS_URL`, `GROQ_API_KEY` |
| [Frontend](frontend/IntervAI/.env.example) | `VITE_FIREBASE_APIKEY` |

### Firebase web and Admin configuration

1. Enable Google as a sign-in provider in Firebase Authentication and allow `localhost` as an authorized domain for development.
2. Set `VITE_FIREBASE_APIKEY` to the web app's client API key. The [web client](frontend/IntervAI/src/utils/firebase.js) defines `authDomain`, `projectId`, `storageBucket`, `messagingSenderId` and `appId` directly. When using your own project, align those fields with its registered web app.
3. Obtain an Admin service account JSON for the same project. Place it at `backend/services/auth/serviceAccountKey.json`. The [Admin initializer](backend/services/auth/config/firebase.js) imports that exact path.

The Firebase web configuration is visible in the browser bundle. Keep the Admin JSON, database credentials and Groq keys private. The root ignore rules exclude the local credentials.

### MongoDB, Redis and Groq

- **MongoDB.** Start MongoDB before the services. The templates use separate local database names on port `27017`. For hosted databases, set each service's `MONGO_URL` and grant access to the corresponding database.
- **Redis.** Start the included Redis container from the project root with the commands below. Compose provides Redis only. The gateway, auth service and resume service must reach the same instance. For a custom Redis URL, set `REDIS_URL` in each process environment before startup because the shared Redis client can initialize before dotenv runs.
- **Groq.** Replace the `GROQ_API_KEY` placeholder in both the resume and interview environments. Both services use ChatGroq from Node.js. Resume text and interview content are sent to the model provider for analysis.

```sh
docker compose -f backend/docker-compose.yml up -d redis
docker compose -f backend/docker-compose.yml exec redis redis-cli ping
```

A successful Redis ping returns `PONG`.

## Running the project

With MongoDB and Redis running, start each process in a separate terminal from the project root. The backend `dev` scripts run `nodemon index.js`. The frontend `dev` script runs Vite.

| Order | Process | Command | Default port |
| --- | --- | --- | --- |
| 1 | Authentication | `npm --prefix backend/services/auth run dev` | 8001 |
| 2 | Resume | `npm --prefix backend/services/resume run dev` | 8002 |
| 3 | Interview | `npm --prefix backend/services/interview run dev` | 8003 |
| 4 | API gateway | `npm --prefix backend/gateway run dev` | 8000 |
| 5 | React frontend | `npm --prefix frontend/IntervAI run dev` | 5173 |

Open [http://localhost:5173](http://localhost:5173) and sign in with Google. Keep port 5173 available because the gateway allows that exact origin. The Axios client targets `http://localhost:8000` and sends cookies with requests.

## API endpoint overview

The browser uses the [gateway](backend/gateway/index.js) at `http://localhost:8000`. The table lists the public-facing paths, including those that require an authenticated session.

| Method | Path | Input or access | Purpose |
| --- | --- | --- | --- |
| GET | `/` | Public | Return a gateway greeting |
| POST | `/api/auth/login` | Firebase ID `token` | Find or create a user and issue a session cookie |
| GET | `/api/auth/logout` | Session cookie if present | Delete the session and clear the cookie |
| GET | `/api/me` | Session | Return the cached user and balance |
| POST | `/api/auth/use-coins` | Session, `coins` and `action` | Deduct coins and update the current session |
| POST | `/api/resume/upload` | Session, multipart `resume` | Analyze and store a PDF resume |
| GET | `/api/resume/get-resume` | Session | Retrieve the user's saved analysis |
| POST | `/api/interview/start` | Session, `type`, `role`, optional `useResume` and `resume` | Generate questions and create an interview |
| POST | `/api/interview/answer` | Session, `interviewId` and `answer` | Evaluate the current answer and return the next question or completed interview |
| GET | `/api/interview/:id` | Session, interview ID | Retrieve the user's interview, including its report when complete |

## Interview coin system

New accounts start with **150 coins**. MongoDB stores the balance in `interviewCoins`. The UI reads `interviewCoin` from the user response.

| Action | Coins charged | When the UI requests payment |
| --- | ---: | --- |
| Analyze a resume in the scorer | 10 | Before upload |
| Upload a new resume during interview setup | 10 | Before upload |
| Start an HR or technical interview | 30 | After the interview is created |
| Print or save a resume PDF | 10 | Before the print dialog opens |
| Print or save an interview report PDF | 10 | Before the print dialog opens |

Reusing an existing analysis skips the upload charge. A fresh upload, an interview and one report print together cost **50 coins**.

**Enforcement limits.** The frontend supplies the charge amount. The [auth controller](backend/services/auth/controllers/auth.controller.js) checks the balance but has no server-side price table or strict positive-integer validation. Charging and delivering a feature are separate requests. A failed upload or canceled print can still cost coins, and an interview can exist after a failed deduction. Concurrent deductions and balances cached in other sessions can diverge. Both print actions use the same `resume-builder` label.

## Current project status and known limitations

The core practice flow is implemented for local development. Production deployment and automated test coverage remain future work.

- **Session and resume state.** The resume fetch runs at app mount, and logout leaves the Redux resume in memory. A saved resume may be missing after sign-in or remain visible after switching accounts in the same tab. The login cookie also uses incorrectly cased `httpOnly` and `sameSite` option names in the source and has `secure` disabled.
- **Uploads.** The scorer advertises 20 MB, interview setup checks 5 MB and Multer accepts up to 20 MB. The gateway proxy's default 1 MB body limit can reject larger uploads first. Concurrent uploads with identical original filenames can collide.
- **Interview recovery.** Reloading resets the browser timer and discards unsubmitted input. A failed answer request can leave controls disabled until refresh. The retrieval endpoint returns the full question list during an interview.
- **AI output.** Prompts request a fixed structure, but parsing does not enforce every question count, duration or score range. Resume project objects are joined as strings, which can omit project details from the interview prompt.
- **Build portability.** [InterviewReport.jsx](frontend/IntervAI/src/pages/InterviewReport.jsx) imports `step3report` while the file is named [Step3report.jsx](frontend/IntervAI/src/components/interview/Step3report.jsx). Case-sensitive filesystems can fail to resolve the import.
- **Navigation.** The dashboard currently provides a greeting and navigation. The sidebar points to `/roadmap` and `/pricing` without matching application routes.

## Future enhancements

- **Interview history** to find completed reports and resume unfinished sessions without a saved URL.
- **Dashboard analytics** to track scores and recurring improvement areas across interviews.
- **Roadmap generation** based on skill gaps and interview feedback.
- **Payment integration** with server-defined prices, a transaction ledger and retry-safe deductions.
- **Automated testing** for authentication, account switching, uploads, coin accounting and interview progression.
- **Production deployment** with environment-specific origins, hardened session settings and isolated internal services.

## Detailed technical documentation

See the [implementation guide](docs/IMPLEMENTATION.md) for service boundaries, data models, API examples, LangGraph execution, failure handling and project interview questions.

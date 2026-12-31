# IntervAI implementation guide

Use the [root README](../README.md) for installation and startup. To trace one answer, start with the [interview engine](#ai-interview-engine), follow the [request sequences](#end-to-end-execution-flows), then compare the [API contracts](#api-documentation) with the [document model](#database-design).

## Contents

1. [Project overview](#project-overview)
2. [Technology selection](#technology-selection)
3. [System architecture](#system-architecture)
4. [Frontend implementation](#frontend-implementation)
5. [Authentication and session management](#authentication-and-session-management)
6. [Interview coins system](#interview-coins-system)
7. [Resume builder](#resume-builder)
8. [AI resume analysis](#ai-resume-analysis)
9. [AI interview engine](#ai-interview-engine)
10. [Live interview implementation](#live-interview-implementation)
11. [Interview report implementation](#interview-report-implementation)
12. [End-to-end execution flows](#end-to-end-execution-flows)
13. [Database design](#database-design)
14. [API documentation](#api-documentation)
15. [Error handling and edge cases](#error-handling-and-edge-cases)
16. [Security implementation and limitations](#security-implementation-and-limitations)
17. [Engineering decisions](#engineering-decisions)
18. [Testing and verification status](#testing-and-verification-status)
19. [Future improvements](#future-improvements)
20. [Project interview preparation](#project-interview-preparation)

## Project overview

**Problem.** Reading sample questions gives a candidate little practice connecting their experience to a role, answering under time pressure or revising a weak explanation.

**Objective.** Let a candidate rehearse an interview and identify specific changes to make before the next attempt.

**Implemented solution.** A candidate can build a resume or analyze a PDF, choose a role and interview type, then submit spoken transcripts, text or code. The system evaluates each answer and saves the final assessment with the interview.

**Status.** The core practice flow is implemented for local development. A saved interview can be opened by URL. The dashboard has a greeting and navigation, with no history listing or performance analytics. Pricing and roadmap links have no matching routes.

## Technology selection

The reasons below explain how each choice fits the code and what it costs to operate.

| Technology | Role and rationale |
| --- | --- |
| React.js | Components keep the form, live media controls and report separate. Effects and refs connect browser events to rendered state. |
| Node.js and Express.js | HTTP handlers await database, Redis and model calls in JavaScript. Each process owns its own routes and configuration. Synchronous PDF file operations can still block the resume process. |
| MongoDB and Mongoose | Schemas describe nested questions, feedback and variable-length resume sections. A single interview read supplies the report page. |
| Redis | A key lookup restores a session on protected requests. Caching analyzed resumes avoids repeated database reads. Both paths depend on Redis availability. |
| Firebase Authentication | Google sign-in runs in the browser. Admin verification gives the auth service a verified UID for account lookup. |
| Redux Toolkit | A single analyzed resume can be reused by the scorer and setup screens without passing it through every route. |
| LangChain.js | ChatGroq provides one invocation interface for the resume, question, evaluation and summary prompts. |
| LangGraph.js | Conditional edges express when feedback should lead to a summary. Explicit state carries the latest evaluation into that step. |
| Groq | Hosts `openai/gpt-oss-120b` for both AI services. This removes local inference requirements and introduces external availability, privacy and quota dependencies. |
| Docker Compose | The [Compose file](../backend/docker-compose.yml) starts Redis on 6379. MongoDB and the application processes run separately. |

## System architecture

```mermaid
flowchart LR
    UI[React and Vite 5173] -->|Google login| FB[Firebase Authentication]
    UI -->|HTTP with cookies| GW[Express gateway 8000]
    GW -->|Auth routes| A[Auth 8001]
    GW -->|Session lookup| R[(Redis)]
    GW -->|Authenticated user ID| P[Resume 8002]
    GW -->|Authenticated user ID| I[Interview 8003]
    A -->|Verify token| FB
    A -->|Session write and delete| R
    A -->|Users| M[(MongoDB)]
    P -->|Cache| R
    P -->|Resumes| M
    I -->|Interviews| M
    P --> LC[LangChain.js]
    I --> LG[LangGraph.js]
    LG --> LC
    LC --> G[Groq LLM]
```

The [gateway](../backend/gateway/index.js) parses JSON and cookies, applies CORS for the local frontend, logs HTTP requests with Morgan and routes by prefix. It handles `/api/me` locally. Auth routes pass directly to the auth service. For resume and interview routes, [isAuth](../backend/gateway/middleware/isAuth.js) loads the session and [proxyWithHeaders](../backend/gateway/utils/proxyWithHeaders.js) sets `x-user-id` before forwarding.

Each service mounts its router at `/` and connects through its own `MONGO_URL`. The MongoDB symbol represents logical storage across those connections. The frontend coordinates charging, uploads and interview creation through separate HTTP requests. For example, it passes the analyzed resume to the interview service in the start request. There is no direct resume-service lookup by the interview controller. This simplifies individual handlers but leaves cross-service consistency to the caller.

## Frontend implementation

[main.jsx](../frontend/IntervAI/src/main.jsx) wraps the app in BrowserRouter and the Redux provider. [App.jsx](../frontend/IntervAI/src/App.jsx) owns `user` and `loading`. Its initial current-user request gates route rendering. An authenticated visit to `/` redirects to the dashboard. All other listed pages redirect signed-out visitors to `/`.

| Route | Component and responsibility |
| --- | --- |
| `/` | Home opens LoginModel and passes the user setter. |
| `/dashboard` | Dashboard owns sidebar visibility and logout. Sidebar shows identity, balance and navigation. |
| `/scorer` | Scorer uploads a file and displays the Redux analysis using Recharts. |
| `/resume` | ResumeBuilder owns the draft and swaps the form for its preview. |
| `/interview` | IntervStart renders Step1setup for role, type and optional resume. |
| `/interview/:id` | InterviewPage fetches progress and mounts Step2interview. |
| `/interview/:id/report` | InterviewReport loads the completed document for Step3report. |

[Axios](../frontend/IntervAI/src/utils/axios.js) targets `http://localhost:8000` with credentials enabled. The [API helpers](../frontend/IntervAI/src/apis/) unwrap response data. Several reads and interview operations return `null` on error, while `useCoins` lets Axios errors reach callers. Login, logout and uploads also use the Axios instance directly.

The [resume slice](../frontend/IntervAI/src/redux/resumeSlice.js) stores `state.resume.resume`. A second mount effect fetches the resume independently of login. It can finish after the user request. A later login does not rerun it, and logout does not reset the slice. Re-upload clears the displayed analysis locally. It leaves the stored record available for future reads.

## Authentication and session management

[LoginModel.handleGoogleLogin](../frontend/IntervAI/src/components/LoginModel.jsx) opens the Google popup and obtains an ID token. [GoogleAuth](../backend/services/auth/controllers/auth.controller.js) calls `verifyIdToken` using [Firebase Admin](../backend/services/auth/config/firebase.js), finds a user by `firebaseUid` or registers one using the decoded name and email. A random UUID becomes the session ID.

```mermaid
sequenceDiagram
    participant B as Browser
    participant G as Gateway
    participant A as Auth service
    participant F as Firebase
    participant M as MongoDB
    participant R as Redis
    B->>F: Google popup and getIdToken
    F-->>B: ID token
    B->>G: POST /api/auth/login
    G->>A: Forward token
    A->>F: Verify with Admin SDK
    F-->>A: Decoded identity
    A->>M: Find by UID or create user
    A->>R: SET session with seven-day TTL
    A-->>G: Set-Cookie and user
    G-->>B: Set session cookie and update React state
    B->>G: GET /api/me after refresh
    G->>R: GET session by cookie ID
    R-->>G: Serialized session
    G-->>B: Current user
    B->>G: GET /api/auth/logout
    G->>A: Forward cookie
    A->>R: Delete session if ID exists
    A-->>G: Clear cookie
    G-->>B: Logout response
```

The cookie has a seven-day maximum age. Redis stores `userId`, `name`, `email` and `interviewCoin`. The login response spreads the user document and adds the singular balance alias. [getCurrentUser](../backend/gateway/controller/user.controller.js) returns the parsed session after refresh. This explains why the sidebar needs the singular alias on both paths even though MongoDB stores `interviewCoins`.

[Dashboard.handleLogout](../frontend/IntervAI/src/pages/Dashboard.jsx) clears React user state after a successful response. The browser Firebase client has no matching sign-out call. Login uses lowercase `httponly` and `samesite` options, so the intended `httpOnly` and `sameSite` attributes can be omitted. The cookie also uses `secure: false`.

## Interview coins system

The [user schema](../backend/services/auth/models/user.model.js) grants **150 coins** on account creation. The UI uses three action labels for five charge points.

| Operation | Coins | Action | Charge timing |
| --- | ---: | --- | --- |
| Scorer upload | 10 | `resume-scorer` | Before analysis |
| Setup upload | 10 | `resume-scorer` | Before upload |
| Start interview | 30 | `start-interview` | After creation, before navigation |
| Resume print | 10 | `resume-builder` | Before print dialog |
| Report print | 10 | `resume-builder` | Before print dialog |

[Scorer](../frontend/IntervAI/src/pages/Scorer.jsx) and setup convert the displayed balance to a number and reject insufficient or non-finite values. The shared print button calls the server directly and handles a 403. The [coin helper](../frontend/IntervAI/src/apis/user.api.js) submits the amount and action.

```mermaid
flowchart TD
    C[UI requests deduction] --> S{Session cookie?}
    S -->|No| U[401]
    S -->|Yes| R[Read and parse Redis session]
    R --> V{Truthy amount?}
    V -->|No| Bad[400]
    V -->|Yes| M[Find MongoDB user by session userId]
    M -->|Missing user| Missing[404]
    M -->|Found| B{Enough coins?}
    B -->|No| Low[403 with current balance]
    B -->|Yes| Save[Subtract and save user]
    Save --> Cache[Rewrite current session with seven-day TTL]
    Cache --> UI[Return balance and update React user]
    R -.->|Expired session and valid amount| Fail[500]
    Cache -.->|Write failure after save| Fail
```

The controller checks truthiness, accepts the client price and echoes `action`. Read, check and save are separate steps. Concurrent callers can overwrite deductions. The session TTL restarts on deduction while the cookie's original deadline remains. Other sessions can retain stale balances. There is no transaction ledger, automatic refund or request deduplication. Failed analysis and canceled printing may cost coins. A failed charge after interview creation can leave an interview stored without navigation.

## Resume builder

[ResumeBuilder](../frontend/IntervAI/src/pages/ResumeBuilder.jsx) initializes a draft from [initialData](../frontend/IntervAI/src/components/resume/initialData.js), tracks the current step and switches to preview while retaining the same draft.

1. [ResumeForm](../frontend/IntervAI/src/components/resume/ResumeForm.jsx) collects contact details, summary and comma-separated skills. It then manages arrays of jobs, projects and education entries with append, indexed update and removal operations.
2. [ATSTemplate](../frontend/IntervAI/src/components/resume/ATSTemplate.jsx) splits and trims skills, formats multiline descriptions and groups entries into printable sections. The template provides an ATS-oriented layout. Scoring is a separate upload flow.
3. [PreviewResume](../frontend/IntervAI/src/components/resume/PreviewResume.jsx) scales the display according to window width and passes the content ref to [DownloadBtn](../frontend/IntervAI/src/components/resume/DownloadBtn.jsx). Back to Edit restores the form.
4. After a successful deduction, `useReactToPrint` opens the browser print workflow. The candidate chooses Save as PDF. The application receives no confirmation that a file was saved.

Reloading discards the draft. Builder projects use fields such as `name` and `techStack`, while analyzed projects use `title` and `description`. The two structures have no automatic conversion.

## AI resume analysis

```mermaid
flowchart TD
    PDF[Choose PDF] --> Charge[Request 10-coin deduction]
    Charge -->|Success| G[Gateway checks session and adds user ID]
    G --> Upload[Multer writes temporary file]
    Upload --> Extract[PDFParse extracts text]
    Extract --> Prompt[LangChain system and human messages]
    Prompt --> Model[Groq returns content]
    Model --> Parse[JSON.parse]
    Parse --> Save[Create or update one resume per user]
    Save --> Cache[Cache in Redis]
    Cache --> Delete[Remove temporary PDF]
    Delete --> Redux[Dispatch setResume and show analysis]
    Parse -.->|Invalid JSON| Error[Attempt cleanup and return error]
```

- **Input.** Setup checks extension, MIME type when supplied, nonempty content and a 5 MB ceiling. The scorer advertises 20 MB. Both send FormData under `resume`. The gateway proxy defaults to a 1 MB body limit, so larger requests can fail before [Multer](../backend/services/resume/middlewares/multer.js) enforces its 20 MB limit and PDF MIME filter.
- **Extraction.** Multer uses the original filename under `../uploads` relative to the process working directory. [extractText](../backend/services/resume/config/pdf.js) reads the file synchronously and awaits `PDFParse.getText()`. There is no OCR step.
- **Analysis.** The [resume agent](../backend/services/resume/agents/resume.agent.js) gives the schema and extraction rules in a system message and passes resume text in a human message. It requests empty values for absent facts, structured projects and education, and a 0–100 score. The [model configuration](../backend/services/resume/config/llm.js) sets temperature 0.2, up to 2,500 output tokens and two retries. This score is a model estimate without a job-description comparison.
- **Persistence.** [uploadResume](../backend/services/resume/controllers/resume.controller.js) directly parses the returned content, looks up the user’s resume, then assigns and saves or creates a document. It writes the full result to Redis and removes the file. The frontend dispatches `setResume(response.data.data)`. Later, `getResume` checks Redis first and repopulates it from MongoDB on a miss.
- **Failure boundaries.** Upload middleware can fail before the controller runs. The controller attempts cleanup on exceptions. An early missing-user-ID return can leave a file behind, and a second unlink failure can interrupt error reporting. Original filenames can collide. A Redis failure after MongoDB save can return an error even though the analysis was stored.

## AI interview engine

The [interview controller](../backend/services/interview/controllers/interview.controller.js) owns persistence. It invokes one compiled JavaScript graph per operation. Each invocation ends before the next HTTP request. The following excerpts come directly from the linked files.

### State and routing

[InterviewState](../backend/services/interview/graph/state.js) declares the channels the nodes can read and write. Each call supplies only the inputs needed for its path. `questions` is the working array, `question` is the current question text, and `currentQuestionIndex` identifies the entry to replace.

```js
const InterviewState = Annotation.Root({
    action: Annotation(),

    type: Annotation(),

    role: Annotation(),

    useResume: Annotation(),

    resume: Annotation(),

    questions: Annotation(),

    question: Annotation(),

    answer: Annotation(),

    difficulty: Annotation(),

    feedback: Annotation(),

    report: Annotation(),

    completed: Annotation(),

    currentQuestionIndex: Annotation(),
});
```

[graph.js](../backend/services/interview/graph/graph.js) registers three nodes and compiles the graph once when the module loads. The first router reads `action`. The second runs only after feedback and reads the controller's `completed` flag.

```js
function router(state) {
    switch (state.action) {

        case "start":
            return "interviewAgent";

        case "feedback":
            return "feedbackAgent";

        default:
            return END;
    }
}


function feedbackRouter(state) {
    if (state.completed) {
        return "summaryAgent";
    }

    return END;
}
```

```mermaid
flowchart LR
    S([START]) -->|start| I[interviewAgent]
    S -->|feedback| F[feedbackAgent]
    S -->|default| E([END])
    I --> E
    F -->|completed is false| E
    F -->|completed is true| A[summaryAgent]
    A --> E
```

The following tail of the graph definition wires the completion branch and builds the callable graph.

```js
    .addConditionalEdges(
        "feedbackAgent",
        feedbackRouter,
        {
            summaryAgent: "summaryAgent",
            [END]: END
        }
    )

    .addEdge(
        "summaryAgent",
        END
    )

    .compile();
```

### Generating the question set

`startInterview` requires a truthy role and type. It forwards the supplied resume object when available. [interviewNode](../backend/services/interview/graph/nodes.js) passes the four configuration fields to the [interview agent](../backend/services/interview/agents/interview.agent.js) and returns `questions`.

```js
        const result = await graph.invoke({
            action: "start",
            role,
            type,
            useResume,
            resume
        });

        const questions = result.questions;
```

```js
        const prompt = data.type?.toLowerCase() === "hr"
            ? hrInterviewPrompt(data)
            : technicalInterviewPrompt(data);

        const response = await llm.invoke(prompt);
```

- The [HR prompt](../backend/services/interview/prompts/hrInterviewPrompt.js) requests six questions in easy, easy, medium, medium, hard, hard order. It covers introductions, communication, conflict and situational judgment with at least 60 seconds per question.
- The [technical prompt](../backend/services/interview/prompts/technicalInterviewPrompt.js) requests four conceptual questions followed by two coding tasks for software roles or practical scenarios for other roles. Its difficulty list labels question five medium, while its coding instructions call for hard difficulty. Timing guidance also overlaps.
- Both include summary, skills, projects, strengths, weaknesses, missing skills and recommendations when `useResume` is true. Joining project objects directly can turn them into `[object Object]`. Experience is absent from the interpolated fields.
- The [LLM client](../backend/services/interview/config/llm.js) uses ChatGroq at temperature 0.2 with two retries. The agents remove JSON fences, trim and parse content. The controller rejects an empty question set, then saves the array with index zero and status `in-progress`. Mongoose constrains type and difficulty, but six questions and timer ranges are prompt instructions. The response uses the actual array length.

### Evaluating an answer

`submitAnswer` finds the document by interview ID and user ID, rejects completed interviews and checks that the stored index points to a question. It places the answer on that question before creating the plain object snapshot. The index is zero-based, so the last answer satisfies `currentQuestion + 1 >= questions.length`.

```js
        currentQuestion.userAnswer = answer;

        const completed =
            interview.currentQuestion + 1 >=
            interview.questions.length;

        const result = await graph.invoke({
            action: "feedback",
            question: currentQuestion.question,
            answer,
            difficulty: currentQuestion.difficulty,
            completed,
            role: interview.role,
            type: interview.type,

            currentQuestionIndex: index,              // Added
            questions: interview.toObject().questions // Modified
        });

        currentQuestion.feedback = result.feedback;

        interview.currentQuestion++;
```

The [feedback agent](../backend/services/interview/agents/feedback.agent.js) receives the question text, submitted answer and difficulty. The [feedback prompt](../backend/services/interview/prompts/feedbackPrompt.js) requests an overall answer score, eight dimensions, at most two sentences of feedback and three short improvements. The node passes no role or interview type to this particular prompt.

```js
        const prompt = feedbackPrompt(data)

        const response = await llm.invoke(prompt);
```

The important detail in [feedbackNode](../backend/services/interview/graph/nodes.js) is the copy of the array. At this point the controller is still awaiting the graph. The summary node needs the new feedback inside that invocation, before the controller can write it to MongoDB.

```js
    // Update current question's feedback
    const questions = state.questions.map((q, index) => {
        if (index === state.currentQuestionIndex) {
            return {
                ...q,
                feedback
            };
        }

        return q;
    });

    return {
        feedback,
        questions
    };
}
```

### Completing the interview

On ordinary turns the controller saves the incremented index and returns the next question with the previous feedback. On the final turn, [summaryNode](../backend/services/interview/graph/nodes.js) passes the updated array to the [summary agent](../backend/services/interview/agents/summary.agent.js).

```js
export async function summaryNode(state) {
    const report = await summaryAgent({
        role: state.role,
        type: state.type,
        questions: state.questions
    });

    return {
        report
    };
}
```

```js
        const prompt = summaryPrompt(data)

        const response = await llm.invoke(prompt);
```

The [summary prompt](../backend/services/interview/prompts/summaryPrompt.js) serializes all questions with answers and feedback. It requests a model-assigned overall score, an 80–120 word summary, three to five strengths and weaknesses apiece and five recommendations. There is no arithmetic aggregation formula. The controller copies the report fields into the interview, marks it `completed` and saves once. If summary generation fails, this request has not yet saved the last answer.

## Live interview implementation

### From setup to the first question

[Step1setup.jsx](../frontend/IntervAI/src/components/interview/Step1setup.jsx) defaults to technical practice and initializes the resume toggle from the current Redux value. It checks the trimmed role, selected resume and balance. A request ref blocks overlapping setup operations. After a successful start response and charge, it navigates using the returned interview ID.

[InterviewPage.jsx](../frontend/IntervAI/src/pages/InterviewPage.jsx) fetches the interview again by route ID. A completed document redirects to its report. Otherwise the page derives `question` from `questions[currentQuestion]` and passes the ID, index, total and question into [Step2interview.jsx](../frontend/IntervAI/src/components/interview/Step2interview.jsx). This fetch also supports a direct visit to a saved URL.

### Browser events and resource ownership

| Concern | Implementation |
| --- | --- |
| Rendering | The component accepts a question string or an object with `question`. Progress uses the current one-based position divided by the total. Answer text and feedback remain local. |
| Speech | A voice-loading effect looks for preferred female or male voices, falls back to the first voice or the browser default and handles delayed availability. `speakText` cancels previous speech, pauses recognition, sets subtitles and uses SpeechSynthesisUtterance. End, error and timeout paths resolve the speech promise. |
| Interviewer video | The selected voice determines which prerecorded clip is used. Speech start plays it and completion pauses it. A click can replay speech when autoplay is blocked. |
| Microphone | `SpeechRecognition` or `webkitSpeechRecognition` runs in continuous English-US mode. Final results append to the answer. Unsupported browsers and permission failures leave typing available. The recognition end event can switch the mic off. |
| Camera | `toggleCamera` guards pending requests and calls `getUserMedia` for video. An effect attaches the stream to the preview. Turning it off stops tracks. No webcam recording is submitted for assessment. |
| Cleanup | Unmount cancels current speech, stops camera tracks, pauses video, removes recognition handlers and aborts recognition. Late camera permission responses release their tracks. Timer effects clear intervals. |

### Timing and submissions

`getTimer` rounds a positive finite duration up to seconds and otherwise uses 60. The live component decrements once per second. [Timer.jsx](../frontend/IntervAI/src/components/interview/Timer.jsx) only renders the percentage and remaining seconds. The clock can run during spoken prompts. Refresh resets it because the database stores a duration, with no deadline.

[CodeEditor.jsx](../frontend/IntervAI/src/components/interview/CodeEditor.jsx) provides Monaco templates for JavaScript, Python, Java and C++. Add To Answer appends code to the textarea with a separator. Changing languages replaces the editor contents. Timeout closes the editor, so only code already added to the answer is submitted.

- **Manual.** `submit` rejects blank input, missing IDs, expired time and in-flight submissions. It locks `submittingRef`, disables the timer, closes the editor and stops recognition before posting.
- **Automatic.** At zero, the timeout effect takes the same lock and uses trimmed text or the literal `No answer provided. Time over.` It speaks a timeout notice before submission.
- **Response.** `isValidResponse` accepts completion or a nonempty next question with an index exactly one greater. The UI displays and speaks feedback, then clears the draft and advances or navigates to the report.
- **Recovery.** Failure releases the submission lock and loading flag but leaves the timer disabled. An alert directs the candidate to refresh. Reloading fetches saved progress and loses unsaved text. A local lock cannot reconcile retries from separate tabs.

## Interview report implementation

[InterviewReport.jsx](../frontend/IntervAI/src/pages/InterviewReport.jsx) uses the same GET request as the interview page. An unfinished interview redirects back to the live route. A failed fetch shows an alert and may leave an empty view. The import spells `step3report` in lowercase, which can prevent resolution on case-sensitive filesystems.

[Step3report.jsx](../frontend/IntervAI/src/components/interview/Step3report.jsx) renders overall score, question count, status, summary, strengths, weaknesses and recommendations. Each question displays the answer, score, clarity, relevance, communication, written feedback and available improvements. Other stored dimensions are absent from the current report UI. Array checks and fallback text protect several missing fields. A displayed zero can also be a schema default.

The report body is attached to `reportRef` and passed to the same paid DownloadBtn as the resume preview. The print workflow excludes the navigation header.

## End-to-end execution flows

These sequences trace successful requests. For protected service calls, forwarding includes the gateway's session lookup and user-ID header. The failure table below covers interrupted flows.

### Login and session restoration

```mermaid
sequenceDiagram
    participant UI as LoginModel and App
    participant F as Firebase
    participant G as Gateway
    participant A as Auth
    participant M as MongoDB
    participant R as Redis
    UI->>F: Sign in and obtain ID token
    UI->>G: POST /api/auth/login
    G->>A: Forward token
    A->>F: Verify identity
    A->>M: Find or register user
    A->>R: Set UUID session
    A-->>G: Cookie and user document with balance alias
    G-->>UI: setUser and redirect to dashboard
    Note over UI: Browser reloads
    UI->>G: GET /api/me with cookie
    G->>R: Read session
    alt Active session
        R-->>G: Cached user
        G-->>UI: Restore user and unlock routes
    else Missing Redis record
        G-->>UI: 401 Session Expired
    end
```

### Resume upload and AI analysis

```mermaid
sequenceDiagram
    participant UI as Scorer or setup
    participant G as Gateway
    participant A as Auth
    participant P as Resume
    participant L as LangChain and Groq
    participant M as MongoDB
    participant R as Redis
    UI->>G: POST /api/auth/use-coins
    G->>A: Charge 10 coins
    A-->>G: Updated balance
    G-->>UI: Update user
    UI->>G: POST /api/resume/upload
    G->>R: Verify session
    G->>P: Forward multipart file and user ID
    P->>P: Store PDF and extract text
    P->>L: Analyze resume
    L-->>P: JSON content
    P->>M: Find and update or create resume
    P->>R: Cache entire resume
    P->>P: Remove file
    P-->>G: Saved analysis
    G-->>UI: Dispatch setResume
```

### Interview creation

```mermaid
sequenceDiagram
    participant UI as Setup
    participant G as Gateway
    participant I as Interview
    participant L as Graph and Groq
    participant M as MongoDB
    participant A as Auth
    UI->>G: POST /api/interview/start
    G->>I: Role, type, resume context and user ID
    I->>L: Invoke start
    L-->>I: Question array
    I->>M: Create in-progress interview
    I-->>G: ID and first question
    G-->>UI: Creation result
    UI->>G: POST /api/auth/use-coins
    G->>A: Charge 30 coins
    A-->>G: Balance
    G-->>UI: Navigate on success
    UI->>G: GET /api/interview/:id
    G->>I: Read owned document
    I->>M: Find by ID and user
    I-->>G: Interview
    G-->>UI: Mount current question
```

### Answer submission and feedback generation

```mermaid
sequenceDiagram
    participant UI as Live interview
    participant G as Gateway
    participant I as Interview
    participant M as MongoDB
    participant L as Feedback node and Groq
    UI->>G: POST /api/interview/answer
    G->>I: Forward interviewId, answer and user ID
    I->>M: Find owned interview
    M-->>I: Active document
    I->>I: Set answer and compute completed false
    I->>L: Evaluate current question
    L-->>I: Feedback and updated questions
    I->>M: Save feedback and advanced index
    I-->>G: Next question and previous feedback
    G-->>UI: Speak feedback and reset timer for next question
```

### Interview completion and report generation

```mermaid
sequenceDiagram
    participant UI as Live interview and report
    participant G as Gateway
    participant I as Interview
    participant M as MongoDB
    participant F as Feedback node
    participant S as Summary node
    UI->>G: POST /api/interview/answer
    G->>I: Final answer
    I->>M: Load owned document
    I->>F: Evaluate with completed true
    F->>S: Updated questions through graph state
    S-->>I: Graph result with report and feedback
    I->>M: Save final answer, feedback, status and report
    I-->>G: completed true and interview
    G-->>UI: Speak feedback and open report route
    UI->>G: GET /api/interview/:id
    G->>I: Fetch report document
    I->>M: Find by ID and user
    I-->>G: Completed interview
    G-->>UI: Render report
```

## Database design

```mermaid
erDiagram
    USER ||--o| RESUME : owns
    USER ||--o{ INTERVIEW : practices
    INTERVIEW ||--o{ QUESTION : embeds
    QUESTION ||--o| FEEDBACK : embeds
    USER {
        ObjectId _id PK
        string firebaseUid UK
        string email UK
        string name
        number interviewCoins
    }
    RESUME {
        ObjectId _id PK
        ObjectId userId UK
        string extractedText
        number score
        string suggestedRole
    }
    INTERVIEW {
        ObjectId _id PK
        ObjectId userId FK
        string type
        string role
        boolean useResume
        number currentQuestion
        string status
        number overallScore
    }
    QUESTION {
        string question
        string userAnswer
        string difficulty
        number timer
    }
    FEEDBACK {
        number score
        string feedback
        string_array improvements
    }
```

The relationships are logical. Services store the user ObjectId without a database-enforced foreign key. Each top-level schema enables timestamps (`createdAt` and `updatedAt`) and uses the default MongoDB `_id` index. The following indexes are declared in code. Live database index creation has not been verified.

| Model | Fields, defaults and indexes |
| --- | --- |
| [User](../backend/services/auth/models/user.model.js) | Required strings `firebaseUid`, `name` and `email`. UID and email have separate unique indexes. Numeric `interviewCoins` defaults to 150 with no minimum constraint. |
| [Resume](../backend/services/resume/models/resume.model.js) | Required unique indexed `userId` and required `extractedText`. Numeric `score` defaults to zero. `summary`, `name`, `email`, `phone` and `suggestedRole` default to empty strings. String arrays hold `skills`, `experience`, `strengths`, `weaknesses`, `missingSkills` and `recommendations`. Education entries contain `institution`, `degree` and `expectedGraduation`. Projects contain `title` and `description`. |
| [Interview](../backend/services/interview/models/interview.model.js) | Required indexed `userId` permits many interviews. Required `type` is `hr` or `technical` and `role` is required. `useResume` defaults false. `currentQuestion` and `overallScore` start at zero. `questions`, `strengths`, `weaknesses` and `recommendations` are arrays. `summary` starts empty. `status` moves from `in-progress` to `completed`. Resume content itself is absent from this schema. |
| Embedded question | Required `question`, empty `userAnswer`, `difficulty` of easy, medium or hard (default easy), numeric `timer` in seconds (default 60) and default feedback object. Position identifies a question. |
| Embedded feedback | Numeric `score`, `correctness`, `clarity`, `relevance`, `detail`, `efficiency`, `communication`, `problemSolving` and `creativity` default to zero. `feedback` is a string and `improvements` a string array. Both embedded schemas disable their own `_id`. |

### Redis records

| Key | Value | Lifetime |
| --- | --- | --- |
| `session:<sessionId>` | JSON user snapshot for authentication and balance display | 604800 seconds on login and each successful charge write. Reads do not renew it. Logout deletes the current key. |
| `resume:<userId>` | Serialized analyzed resume including extracted text | No application TTL. Replaced on successful upload or populated after a cache miss. |

## API documentation

The default gateway base is `http://localhost:8000`. Append each method's path to that base unless the table gives another port. All success examples use HTTP 200. Body examples use JSON except the multipart upload and the greeting strings. Examples are synthetic and abbreviated, with identifiers, timestamps, arrays and defaulted fields omitted where useful. They are illustrations of the response shapes, not captured requests.

**Shared session errors.** For `/api/me`, resume and interview routes, send the `session` cookie. The gateway returns 401 `{"message":"Unauthorized"}` for a missing cookie, 401 `{"message":"Session Expired"}` for an absent Redis record or 500 `{"message":"<error message>"}` on an exception. Auth routes handle their own validation. No query parameters are required by these handlers.

### Service greetings

All four handlers are public, accept no body or parameters and immediately send the indicated string. None defines a handler-specific error response or checks database readiness.

| Method and local URL | Service and source | HTTP 200 body |
| --- | --- | --- |
| GET `http://localhost:8000/` | [Gateway](../backend/gateway/index.js) | `hello gateway` |
| GET `http://localhost:8001/` | [Authentication](../backend/services/auth/index.js) | `auth service` |
| GET `http://localhost:8002/` | [Resume](../backend/services/resume/index.js) | `resume service` |
| GET `http://localhost:8003/` | [Interview](../backend/services/interview/index.js) | `interview service` |

### POST /api/auth/login

**Auth service · [GoogleAuth](../backend/services/auth/controllers/auth.controller.js).** No existing session required. Send `{"token":"<Firebase ID token>"}`. Verify the token, find or create the user, save a new session and set the cookie. The returned document includes both balance spellings.

```json
{"success":true,"user":{"_id":"000000000000000000000001","firebaseUid":"<uid>","name":"<name>","email":"<email>","interviewCoins":150,"interviewCoin":150}}
```

Failure returns 500 with the JSON string `"google auth error"`, including verification failures.

### GET /api/auth/logout

**Auth service · logOut.** Optional cookie, no body. Delete its Redis key if present, clear the cookie and return `{"success":true,"message":"LogOut Successfully"}`. Exceptions return 500 `{"success":false,"message":"<error message>"}`.

### GET /api/me

**Gateway · [getCurrentUser](../backend/gateway/controller/user.controller.js).** Session required, no body. Return `req.user` from middleware. Shared session errors apply. A controller exception returns 500 `{"success":false,"message":"<error message>"}`.

```json
{"success":true,"user":{"userId":"000000000000000000000001","name":"<name>","email":"<email>","interviewCoin":150}}
```

### POST /api/auth/use-coins

**Auth service · useCoins.** Session cookie required. Example body `{"coins":10,"action":"resume-scorer"}`. The controller checks the cookie and amount, uses the session to find the user, checks funds, saves the deduction and replaces the session snapshot. `action` is echoed when supplied.

```json
{"success":true,"message":"Interview coins updated successfully","action":"resume-scorer","interviewCoin":140}
```

- 401 `{"message":"Unauthorized"}` or 400 `{"success":false,"message":"Coins are required"}`.
- 404 `{"success":false,"message":"User not found"}` or 403 `{"success":false,"message":"Not enough interview coins","interviewCoin":5}`.
- 500 `{"success":false,"message":"Failed to update interview coins"}`, including an expired Redis record accessed with a valid amount.

### POST /api/resume/upload

**Resume service · [uploadResume](../backend/services/resume/controllers/resume.controller.js).** Session required. Send `multipart/form-data` with one PDF in `resume`. The [router](../backend/services/resume/routes/resume.route.js) runs Multer before extraction, AI analysis, persistence, caching and cleanup.

```json
{"success":true,"message":"Resume analyzed successfully","data":{"userId":"000000000000000000000001","score":78,"skills":["JavaScript"],"projects":[{"title":"Example","description":"A task tracker"}],"suggestedRole":"Frontend Developer"}}
```

Missing file returns 400 `{"success":false,"message":"Resume PDF is required"}`. Missing forwarded identity returns 400 `{"success":false,"message":"UserId is required"}`. Controller exceptions normally return 500 `{"success":false,"message":"<error message>"}`. Middleware and proxy failures can use a different format.

### GET /api/resume/get-resume

**Resume service · getResume.** Session required, no body. Read the user's key or load and cache the MongoDB document. `source` is `redis` or `mongoDb`.

```json
{"success":true,"source":"redis","data":{"userId":"000000000000000000000001","score":78,"skills":["JavaScript"]}}
```

A miss in both stores returns 404 `{"success":false,"message":"resume not found"}`. Exceptions return 500 `{"success":false,"message":"<error message>"}`.

### POST /api/interview/start

**Interview service · [startInterview](../backend/services/interview/controllers/interview.controller.js).** Session required. Example body `{"type":"technical","role":"Backend Developer","useResume":false,"resume":{}}`. Supply `hr` or `technical` and a role. The last two fields default to false and an empty object. Generate, save and return the first question.

```json
{"success":true,"interviewId":"000000000000000000000002","currentQuestion":0,"totalQuestions":6,"question":{"question":"What is a cache?","difficulty":"easy","timer":60,"userAnswer":""}}
```

Missing inputs return 400 `{"success":false,"message":"Interview type and role are required"}`. An empty result returns 500 `{"success":false,"message":"Failed to generate interview questions"}`. Thrown errors use the exception message.

### POST /api/interview/answer

**Interview service · submitAnswer.** Session required. Example body `{"interviewId":"000000000000000000000002","answer":"A cache stores reusable results."}`. The server selects the question by the saved index, evaluates the answer and saves progress. In a continuing response, `feedback` belongs to the previous question.

```json
{"success":true,"completed":false,"currentQuestion":1,"question":{"question":"When should a cache expire?","difficulty":"easy","timer":75},"feedback":{"score":72,"clarity":80,"feedback":"Explain when a cached value becomes stale.","improvements":["Discuss expiration."]}}
```

The final response includes the saved interview and last feedback.

```json
{"success":true,"completed":true,"interview":{"_id":"000000000000000000000002","currentQuestion":6,"status":"completed","overallScore":76,"summary":"Clear explanations with limited examples."},"feedback":{"score":81,"feedback":"Good example."}}
```

- 400 `{"success":false,"message":"Interview Id and Answer are required"}`. Other 400 messages are `Interview already completed` and `Invalid question index`.
- 404 `{"success":false,"message":"Interview not found"}` for a missing or unowned record.
- 500 `{"success":false,"message":"Failed to generate feedback."}` or `{"success":false,"message":"Failed to generate summary."}` for agent failures.

### GET /api/interview/:id

**Interview service · getInterview.** Session required. Supply the interview ObjectId as `id` in the path, no body. Query with `_id` and the forwarded user ID. Both live and report pages receive the full document, including upcoming questions or completed feedback.

```json
{"success":true,"interview":{"_id":"000000000000000000000002","type":"technical","role":"Backend Developer","status":"in-progress","currentQuestion":0,"questions":[{"question":"What is a cache?","difficulty":"easy","timer":60}]}}
```

A missing or unowned interview returns 404 `{"success":false,"message":"Interview not found"}`. A malformed ID can cause a Mongoose cast error and 500 `{"success":false,"message":"<error message>"}`.

## Error handling and edge cases

| Scenario | Current behavior | Recommended follow-up |
| --- | --- | --- |
| Invalid Google token | Login returns 500 and the modal logs the error. | Distinguish invalid credentials from infrastructure failures and show a sign-in message. |
| Expired session | Gateway returns 401. A stale cookie on the coin path can cause 500. Several helpers return null for both. | Normalize expiry handling and reset user-scoped state. |
| Insufficient coins | Setup and scorer check locally. Backend returns 403 with balance. Axios rejects the request. | Reconcile the displayed balance with the server response. |
| Invalid PDF | Setup rejects invalid files early. Multer checks MIME type and size. Upload errors can follow charging. | Align gateway and UI limits, validate content and guarantee cleanup. |
| Missing resume | Retrieval returns 404. The UI can show the upload view. Setup blocks a requested resume-based interview without one. | Give cache failures and genuinely missing records different UI states. |
| Failed AI call or malformed JSON | Agents throw and controllers usually return 500. The last answer can remain unsaved on summary failure. | Validate structured outputs and allow a report retry from persisted feedback. |
| Missing interview | The live page redirects to setup after an alert. The report page can render nothing. | Offer a retry and distinguish network errors from absent records. |
| Duplicate answer | Local lock blocks same-component repeats. The server rejects completed interviews. A delayed retry can land on the next question. | Require an expected index and a durable request identifier. |
| Timeout | Automatic submission uses saved textarea content or a fallback sentence. Errors can leave controls disabled. | Restore progress from server time and reconcile an uncertain submission. |
| Media permission failure | Recognition errors disable the microphone. Camera failure triggers an alert. Text input remains available while the timer runs. | Surface persistent capability hints and permission recovery steps. |
| Missing feedback or report fields | Spoken fallback, default scores and conditional rendering cover partial data. Missing final report objects can fail controller field access. | Validate required report fields and distinguish missing scores from zero. |

## Security implementation and limitations

- **Identity and authorization.** Admin token verification establishes identity. Gateway middleware validates the opaque session ID. Interview reads and writes include the owner ID. Resume reads use the same identity. Internal services trust the forwarded header, so deployment must isolate them from direct untrusted requests.
- **Configuration.** The [root ignore rules](../.gitignore) exclude local environment files, service account files, keys, uploads and logs while retaining the five example environments. Firebase web identifiers are browser-visible. The Admin JSON, database credentials and Groq keys belong on the server. The [Redis client](../backend/shared/redis/redis.js) initializes on import, so a custom URL may need to be in the process environment before dotenv runs.
- **Personal data.** Resume text and contact details persist in MongoDB and Redis. Interview responses and feedback persist in MongoDB. Resume text and answer content reach Groq. The [interview API helper](../frontend/IntervAI/src/apis/interview.api.js) logs complete responses. Logout does not clear the Redux resume, so switching accounts in the same tab can expose the previous analysis.
- **Validation and cost.** The resume controller spreads model output into persistence operations without an explicit field allowlist. The coin amount and paid operation are independently supplied. No application-level rate limiter, strict pricing policy, atomic balance condition or replay protection was found. Request locks in React cover only a single UI instance.
- **Deployment boundary.** Local CORS and cookie settings, the shared Redis port and service startup before database readiness need review for a hosted environment. An ignore rule protects against accidental staging, not public access to a running service.

## Engineering decisions

| Decision | Benefit in this application | Trade-off or alternative |
| --- | --- | --- |
| Microservices vs monolith | Separate auth, file processing and interview workloads can run in independent processes. | A monolith would simplify startup and coordination. The current gateway introduces extra HTTP boundaries and charge reconciliation work. |
| Redis sessions vs stateless JWTs | Deleting one session key invalidates that login immediately at the gateway. Firebase ID tokens bootstrap sign-in. | Session checks require a live Redis read. Locally verified access tokens reduce lookups but require a separate early-revocation strategy. |
| Embedded MongoDB questions | A single interview read supplies question order, answers and scores for summary generation. | Document size grows with answers. The current full-document API also reveals future questions. |
| LangGraph vs direct LLM calls | The final-turn branch and state update are visible in one graph. A direct LangChain call suffices for resume analysis. | Graph routing adds state definitions and node contracts. The controller still owns persistence and recovery. |
| Redux vs local state | Analyzed data spans routes. Media streams, timers and unfinished answers belong to one screen. | Redux needs an account lifecycle. Local drafts disappear on reload. |
| Cache-aside reads and write-through updates | Redis serves repeated resume reads. Uploads update MongoDB and then refresh the cache. | A failed second write leaves stores inconsistent. A cache exception currently stops the read before database fallback. |
| Prompt and agent separation | Prompt files express the task. Agents handle invocation and parsing. Nodes decide how to move results through the workflow. | Similar parsing logic appears in three agents, and prompt changes can drift away from schema constraints. |

## Testing and verification status

The [frontend manifest](../frontend/IntervAI/package.json) exposes `npm run dev`, `npm run build`, `npm run lint` and `npm run preview` from `frontend/IntervAI`. The gateway and three service manifests use `npm run dev` for Nodemon. The [backend root](../backend/package.json) has a placeholder test script that exits with an error. No project-owned automated test suite was found.

The following is a manual test plan. No build, lint, browser or live provider result is asserted here.

| Exercise | What to inspect |
| --- | --- |
| Login, reload, logout and switch accounts | Compare balance aliases, session expiry and resume isolation across accounts. |
| Upload a small text PDF, then reload | Check the charge, score, cached source and temporary directory. Repeat with invalid and oversized input. |
| Build and print a resume | Check added and removed sections, preview layout, print cancellation and balance. |
| Run HR and technical interviews | Check resume context, returned question count, typed answers, dictation, camera denial, editor input and timeouts. |
| Refresh mid-question and simulate a lost response in a test environment | Compare the saved index, unsaved draft, timer and ability to recover without duplicate charges or answers. |
| Complete a session | Compare last-answer feedback with the saved report. Revisit both routes and inspect the printed report. |
| Build on a case-sensitive filesystem | Check the report import casing and inspect lint output separately. |

## Future improvements

1. **Consistency.** Enforce prices on the server, use atomic conditional deductions and persist idempotency keys for charges and answers. Record failed operations and compensating credits before integrating payments.
2. **Recovery.** Persist question deadlines, validate model responses against schemas, retain final feedback when summary generation fails and support safe retries.
3. **Candidate experience.** Add interview history, dashboard analytics and a roadmap builder that turns repeated weaknesses into practice tasks.
4. **Verification and delivery.** Add unit, integration and browser tests. Run build, lint and tests in CI/CD. Prepare production deployment with isolated services, managed credentials and readiness checks.

## Project interview preparation

### Architecture and authentication

1. **What happens between Google sign-in and the first dashboard render?** LoginModel posts the ID token, the auth service verifies it and creates a session, then React sets the returned user and redirects.
2. **Why use a Firebase token and a Redis session together?** Firebase verifies Google identity at sign-in. Redis supplies the application session and allows explicit deletion on logout.
3. **Which component owns route protection?** App checks React user state for navigation. Backend middleware enforces access to protected data independently.
4. **What did the coin display bug reveal?** Login originally exposed only the plural database field. Refresh returned the singular session field. The login alias now matches the sidebar lookup.
5. **How does the gateway communicate identity?** It parses the session record and writes its user ID into the proxied request header.
6. **Why does a gateway greeting not prove readiness?** It returns a fixed string. The downstream services start listening before their database connections finish.
7. **Why can a second account see an earlier resume?** Redux outlives the dashboard component. Logout clears only the user and the resume fetch runs on initial mount.

### Storage and charging

8. **How many analyzed resumes can a user have?** The unique resume user index targets one document. Upload updates the existing document or creates it.
9. **What happens on a resume cache miss?** The controller looks up MongoDB, returns 404 if absent or fills Redis and reports `mongoDb` as the source.
10. **Does every session read extend the login?** No. Login and coin writes set Redis expiry. Reads do not refresh it.
11. **How much does a new upload, interview and report print cost?** Ten plus thirty plus ten equals 50 coins. Reusing a saved analysis reduces that flow to 40.
12. **Why can a paid upload fail without a refund?** Deduction completes in an earlier request. The upload path has no compensation transaction.
13. **Why is a balance check followed by save vulnerable to concurrency?** Two requests can read the same balance before either writes. Both can compute from that original value.
14. **How would you improve deduction consistency?** Map each action to a server price, condition the update on available balance and record an operation ID so retries reuse the result. This is proposed work.
15. **Why can two sessions disagree on coins?** The current Redis record is rewritten after a charge. Other session snapshots keep their previous values.

### Resume and AI workflows

16. **How does the builder differ from the scorer?** The builder edits a temporary structured draft. The scorer extracts text from a PDF and stores an AI-generated analysis.
17. **Why might a 2 MB PDF fail despite the scorer's 20 MB label?** The gateway proxy can reject the multipart body before the larger Multer limit applies.
18. **How does the model produce the ATS score?** A system prompt requests a numeric rating from extracted text. It is a model estimate without a target job-description comparison.
19. **Why does project personalization sometimes lose detail?** The prompt joins project objects directly. Their default string representation can omit both title and description.
20. **Where is interview state stored between turns?** MongoDB holds the document and current index. A new graph invocation receives the data needed for each turn.
21. **What makes the graph choose summary generation?** The controller marks the turn complete when advancing would reach the array length. The feedback router reads that flag.
22. **Why update feedback inside the graph and again in the controller?** The graph copy supplies the summary immediately. The controller assignment persists the result in the Mongoose document.
23. **Are questions adaptive after each answer?** The start agent generates the collection up front. Later turns evaluate answers and advance through the stored array.
24. **How many model calls does a six-question interview normally request?** One generation, six evaluations and one summary produce eight invocations before retries or separate resume analysis.
25. **Why can the overall score differ from the mean answer score?** The summary prompt asks the model for a holistic score. There is no arithmetic average in the controller.
26. **What happens if summary generation fails?** The last save follows the graph result. A failed graph can leave the previous question index and omit the last answer from storage.

### Live interaction and reliability

27. **How is the interviewer simulated?** Browser speech synthesis reads the text. A prerecorded video plays while speech is active.
28. **What data reaches the answer API from speech and camera?** Final speech transcripts join the answer text. The camera stream stays in the local preview.
29. **Why use a ref for the submission lock?** Both timeout and click handlers can inspect an immediately updated value before React rerenders. The lock does not coordinate other clients.
30. **What happens to code at timeout?** Code already attached is part of the answer. Text still in the editor modal is lost when it closes.
31. **Why can retrying an answer advance the wrong question?** The request supplies no expected index. If the first write succeeded, the server reads the next index on retry.
32. **How does the app prevent an unfinished report from appearing?** InterviewReport checks the stored status and redirects an unfinished session to the live page.
33. **Why can a canceled PDF still cost coins?** The shared download component awaits a successful deduction before opening the browser print dialog.
34. **Which regression test would you prioritize for the graph?** Submit a final answer using controlled model responses and assert that the summary receives that answer's evaluation and that the saved report contains the same feedback.

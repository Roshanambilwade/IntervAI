import { SystemMessage, HumanMessage } from "@langchain/core/messages";
import llm from "../config/llm.js";

export const resumeAgent = async (resumeText) => {
    const response = await llm.invoke([
        new SystemMessage(`
    You are an Expert ATS Resume Analyzer.

    Analyze the given resume and extract the following information:

    - Full Name
    - Email
    - Phone Number
    - Professional Summary
    - Technical Skills
    - Projects
    - Education
    - Experience
    - Strengths
    - Weaknesses
    - Missing Skills
    - Suggested Job Role
    - ATS Score (0-100)
    - Recommendations

    IMPORTANT RULES:

    1. Return ONLY valid JSON.
    2. Do not use markdown.
    3. Do not explain anything.
    4. Do not add extra text.
    5. Every field must exist.
    6. Do not invent information.
    7. Use empty strings for missing text fields.
    8. Use empty arrays for missing list fields.
    9. ATS score must be a number between 0 and 100.
    10. Follow the exact JSON structure provided below.
    11. NEVER return projects or education as strings.
    12. Every project and education entry MUST be an object.

    PROJECTS RULES:

    Each project must contain:
    - title
    - description

    EDUCATION RULES:

    Each education entry must contain:
    - institution
    - degree
    - expectedGraduation

    EXPERIENCE RULES:

    Experience must be an array of strings.

    RESPONSE FORMAT:

    {
        "name": "",
        "email": "",
        "phone": "",
        "summary": "",
        "skills": [],

        "projects": [
            {
                "title": "",
                "description": ""
            }
        ],

        "education": [
            {
                "institution": "",
                "degree": "",
                "expectedGraduation": ""
            }
        ],

        "experience": [],

        "strengths": [],
        "weaknesses": [],
        "missingSkills": [],
        "suggestedRole": "",
        "score": 0,
        "recommendations": []
    }
`),

        new HumanMessage(`
            Analyze the following resume and extract the required information.

            Resume Content:
            ${resumeText}
        `)
    ]);

    return response.content;
};

export default resumeAgent;
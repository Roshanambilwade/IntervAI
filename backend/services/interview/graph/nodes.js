import { feedbackAgent } from "../agents/feedback.agent.js";
import { interviewAgent } from "../agents/interview.agent.js";
import { summaryAgent } from "../agents/summary.agent.js";

export async function interviewNode(state) {
    const questions = await interviewAgent({
        role: state.role,
        type: state.type,
        useResume: state.useResume,
        resume: state.resume
    });

    return {
        questions
    };
}

export async function feedbackNode(state) {
    const feedback = await feedbackAgent({
        question: state.question,
        answer: state.answer,
        difficulty: state.difficulty
    });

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
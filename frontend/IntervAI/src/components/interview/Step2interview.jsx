import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useNavigate } from "react-router-dom";

import Timer from "./Timer";
import CodeEditor from "./CodeEditor";
import { submitAnswer } from "../../apis/interview.api";

import {
    FiMic,
    FiMicOff,
    FiCamera,
    FiCameraOff,
    FiCode,
    FiClock,
    FiMessageSquare,
    FiArrowRight
} from "react-icons/fi";

import maleVideo from "../../assets/male-ai.mp4";
import femaleVideo from "../../assets/female-ai.mp4";


const getTimer = (question) => {

    const timer = Number(question?.timer);

    return Number.isFinite(timer) && timer > 0
        ? Math.ceil(timer)
        : 60;
};


function Step2interview({ interviewData, user }) {

    const navigate = useNavigate();
    const userName = user?.name || "Candidate";

    // State

    const [question, setQuestion] = useState(interviewData?.question);

    const [currentIndex, setCurrentIndex] = useState(
        Number(interviewData?.currentQuestion) || 0
    );

    const [answer, setAnswer] = useState("");
    const [feedback, setFeedback] = useState(null);
    const [loading, setLoading] = useState(false);

    const [timeLeft, setTimeLeft] = useState(
        getTimer(interviewData?.question)
    );

    const [timerActive, setTimerActive] = useState(true);


    // UI toggles

    const [micOn, setMicOn] = useState(false);
    const [cameraOn, setCameraOn] = useState(false);
    const [codeOpen, setCodeOpen] = useState(false);


    // Speech

    const [isAIPlaying, setIsAIPlaying] = useState(false);
    const [subtitle, setSubtitle] = useState("");
    const [selectedVoice, setSelectedVoice] = useState(undefined);
    const [voiceGender, setVoiceGender] = useState("female");
    const [introSpoken, setIntroSpoken] = useState(false);


    // Refs

    const aiVideoRef = useRef(null);
    const userVideoRef = useRef(null);
    const recognitionRef = useRef(null);
    const streamRef = useRef(null);

    const submittingRef = useRef(false);
    const mountedRef = useRef(false);

    const micOnRef = useRef(false);
    const listeningRef = useRef(false);
    const cameraPendingRef = useRef(false);
    const speechCancelRef = useRef(null);


    const videoSource =
        voiceGender === "female" ? femaleVideo : maleVideo;

    const progress = interviewData?.totalQuestions
        ? Math.min(
            100,
            ((currentIndex + 1) / interviewData.totalQuestions) * 100
        )
        : 0;

    const showMicon = micOn && !isAIPlaying && !loading;

    const questionText =
        typeof question === "string"
            ? question
            : question?.question;


    // Cleanup when component unmounts

    useEffect(() => {

        mountedRef.current = true;

        return () => {

            mountedRef.current = false;

            speechCancelRef.current?.();

            streamRef.current
                ?.getTracks()
                .forEach((t) => t.stop());

            streamRef.current = null;

            aiVideoRef.current?.pause();
        };

    }, []);


    // Speech recognition

    useEffect(() => {

        const SpeechRecognition =
            window.SpeechRecognition ||
            window.webkitSpeechRecognition;

        if (!SpeechRecognition) return;

        const rec = new SpeechRecognition();

        rec.lang = "en-US";
        rec.continuous = true;
        rec.interimResults = false;

        rec.onresult = (e) => {

            if (
                !mountedRef.current ||
                !listeningRef.current ||
                submittingRef.current
            ) return;

            const t = Array.from(e.results)
                .slice(e.resultIndex)
                .filter((result) => result.isFinal)
                .map((result) => result[0].transcript)
                .join(" ");

            if (t.trim()) {

                setAnswer((prev) => prev + " " + t);
            }
        };


        // Microphone permission and recognition errors

        rec.onerror = (e) => {

            if (
                !mountedRef.current ||
                !listeningRef.current ||
                e.error === "aborted"
            ) return;

            console.log("Speech recognition error:", e.error);

            listeningRef.current = false;
            micOnRef.current = false;

            setMicOn(false);

            if (e.error === "not-allowed") {

                alert("Microphone permission denied.");

            } else if (e.error === "audio-capture") {

                alert("No microphone is available.");

            } else if (e.error === "network") {

                alert("Network error during speech recognition.");
            }
        };


        rec.onend = () => {

            if (
                mountedRef.current &&
                listeningRef.current
            ) {

                listeningRef.current = false;
                micOnRef.current = false;

                setMicOn(false);
            }
        };


        recognitionRef.current = rec;

        return () => {

            listeningRef.current = false;

            rec.onresult = null;
            rec.onerror = null;
            rec.onend = null;

            try {

                rec.abort();

            } catch (error) {

                console.log(error);
            }

            recognitionRef.current = null;
        };

    }, []);


    // Start microphone

    const startMic = () => {

        if (!recognitionRef.current) {

            alert("Speech recognition is not supported in this browser.");

            return false;
        }

        if (listeningRef.current) return true;

        try {

            listeningRef.current = true;

            recognitionRef.current.start();

            return true;

        } catch (error) {

            listeningRef.current = false;

            console.log(error);

            return false;
        }
    };


    // Stop microphone

    const stopMic = () => {

        listeningRef.current = false;

        try {

            recognitionRef.current?.abort();

        } catch (error) {

            console.log(error);
        }
    };


    // Toggle microphone

    const toggleMic = () => {

        if (
            isAIPlaying ||
            loading ||
            submittingRef.current
        ) return;

        if (micOn) {

            micOnRef.current = false;

            stopMic();

            setMicOn(false);

        } else {

            const started = startMic();

            micOnRef.current = started;

            setMicOn(started);
        }
    };


    // Toggle camera

    const toggleCamera = async () => {

        if (cameraPendingRef.current) return;

        if (cameraOn) {

            streamRef.current
                ?.getTracks()
                .forEach((t) => t.stop());

            streamRef.current = null;

            setCameraOn(false);

        } else {

            cameraPendingRef.current = true;

            try {

                if (!navigator.mediaDevices?.getUserMedia) {

                    throw new Error("Camera unavailable");
                }

                const stream =
                    await navigator.mediaDevices.getUserMedia({
                        video: true
                    });

                if (!mountedRef.current) {

                    stream.getTracks().forEach((t) => t.stop());

                    return;
                }

                streamRef.current = stream;

                setCameraOn(true);

            } catch (error) {

                console.log(error);

                if (mountedRef.current) {

                    setCameraOn(false);

                    alert("Camera access denied or unavailable.");
                }

            } finally {

                cameraPendingRef.current = false;
            }
        }
    };


    // Attach stream after video element renders

    useEffect(() => {

        if (cameraOn && userVideoRef.current) {

            userVideoRef.current.srcObject = streamRef.current;
        }

    }, [cameraOn]);


    // Add code to answer

    const handleSubmitCode = (code) => {

        if (
            submittingRef.current ||
            !timerActive ||
            timeLeft <= 0
        ) {

            setCodeOpen(false);

            return;
        }

        if (typeof code !== "string" || !code.trim()) {

            setCodeOpen(false);

            return;
        }

        setAnswer((prev) => {

            const separator = prev.trim()
                ? "\n\n--- Code ---\n"
                : "--- Code ---\n";

            return prev + separator + code;
        });

        setCodeOpen(false);
    };


    // Load voices

    useEffect(() => {

        if (!window.speechSynthesis) {

            setSelectedVoice(null);

            return;
        }

        let loaded = false;

        const load = () => {

            if (loaded) return;

            const voices = window.speechSynthesis.getVoices();

            if (!voices.length) return;

            loaded = true;

            const female = voices.find(
                (v) => /zira|samantha|female/i.test(v.name)
            );

            const male = voices.find(
                (v) => /david|mark|\bmale\b/i.test(v.name)
            );

            if (female) {

                setSelectedVoice(female);
                setVoiceGender("female");

            } else if (male) {

                setSelectedVoice(male);
                setVoiceGender("male");

            } else {

                setSelectedVoice(voices[0]);
                setVoiceGender("female");
            }
        };

        load();

        window.speechSynthesis.onvoiceschanged = load;


        // Use default voice if browser voices fail to load

        const fallback = setTimeout(() => {

            if (!loaded) {

                loaded = true;

                setSelectedVoice(null);
            }

        }, 1200);

        return () => {

            clearTimeout(fallback);

            window.speechSynthesis.onvoiceschanged = null;
        };

    }, []);


    // Text to speech

    const speakText = (text) => {

        return new Promise((resolve) => {

            if (
                !mountedRef.current ||
                !window.speechSynthesis ||
                !window.SpeechSynthesisUtterance ||
                typeof text !== "string" ||
                !text.trim()
            ) {

                resolve(false);

                return;
            }


            // Cancel previous speech if it is still running

            speechCancelRef.current?.();

            window.speechSynthesis.cancel();

            stopMic();


            const utter = new SpeechSynthesisUtterance(

                text
                    .replace(/,/g, ", ... ")
                    .replace(/\./g, ". ... ")
            );

            if (selectedVoice) {

                utter.voice = selectedVoice;
            }

            utter.rate = 0.92;
            utter.pitch = 1.05;
            utter.volume = 1;


            let finished = false;
            let speechTimeout;
            let endTimeout;


            // Complete speech safely

            const finish = (
                success,
                cancelled = false
            ) => {

                if (finished) return;

                finished = true;

                clearTimeout(speechTimeout);
                clearTimeout(endTimeout);

                utter.onstart = null;
                utter.onend = null;
                utter.onerror = null;

                speechCancelRef.current = null;

                if (cancelled) {

                    window.speechSynthesis.cancel();
                }

                if (mountedRef.current) {

                    aiVideoRef.current?.pause();

                    setIsAIPlaying(false);

                    setSubtitle(
                        success || cancelled
                            ? ""
                            : "Click the AI video to enable voice."
                    );


                    // Resume microphone if it was enabled

                    if (
                        !cancelled &&
                        micOnRef.current &&
                        !submittingRef.current
                    ) {

                        const started = startMic();

                        if (!started) {

                            micOnRef.current = false;

                            setMicOn(false);
                        }
                    }
                }

                resolve(success);
            };


            speechCancelRef.current = () => {

                finish(false, true);
            };


            utter.onstart = () => {

                if (!mountedRef.current || finished) return;

                setIsAIPlaying(true);

                aiVideoRef.current
                    ?.play()
                    ?.catch((error) => console.log(error));
            };


            utter.onend = () => {

                if (finished) return;

                aiVideoRef.current?.pause();

                endTimeout = setTimeout(() => {

                    finish(true);

                }, 300);
            };


            utter.onerror = (error) => {

                console.log("Speech error:", error);

                finish(false);
            };


            setSubtitle(text);

            setIsAIPlaying(true);


            // Prevent hanging if speech end/error events fail

            speechTimeout = setTimeout(() => {

                finish(false, true);

            }, Math.max(15000, text.length * 150 + 5000));


            try {

                window.speechSynthesis.speak(utter);

            } catch (error) {

                console.log(error);

                finish(false);
            }
        });
    };


    // Interview introduction

    useEffect(() => {

        if (
            selectedVoice === undefined ||
            introSpoken ||
            !questionText
        ) return;

        let cancelled = false;

        const runIntro = async () => {

            setIntroSpoken(true);

            await new Promise(
                (r) => setTimeout(r, 1200)
            );

            if (
                cancelled ||
                !mountedRef.current ||
                submittingRef.current
            ) return;


            const spoken = await speakText(

                `Welcome ${userName.split(" ")[0]}! Let's begin your interview.`
            );

            if (
                !spoken ||
                cancelled ||
                !mountedRef.current
            ) return;


            await new Promise(
                (r) => setTimeout(r, 900)
            );

            if (
                cancelled ||
                !mountedRef.current ||
                submittingRef.current
            ) return;

            await speakText(questionText);
        };

        runIntro();

        return () => {

            cancelled = true;
        };

    }, [selectedVoice, question, currentIndex]);


    // Speak next question

    useEffect(() => {

        if (
            selectedVoice === undefined ||
            !introSpoken ||
            !questionText
        ) return;

        let cancelled = false;

        const speakQuestion = async () => {

            await new Promise(
                (r) => setTimeout(r, 900)
            );

            if (
                cancelled ||
                !mountedRef.current ||
                submittingRef.current
            ) return;

            await speakText(questionText);
        };

        speakQuestion();

        return () => {

            cancelled = true;
        };

    }, [question, currentIndex]);


    // Reset timer for next question

    useEffect(() => {

        setTimeLeft(getTimer(question));

        setTimerActive(Boolean(questionText));

    }, [question, currentIndex]);


    // Timer countdown

    useEffect(() => {

        if (
            timeLeft <= 0 ||
            !timerActive ||
            !questionText
        ) return;

        const t = setInterval(

            () => setTimeLeft((p) => Math.max(0, p - 1)),

            1000
        );

        return () => clearInterval(t);

    }, [timeLeft, timerActive]);


    // Validate API response

    const isValidResponse = (res) => {

        if (!res || res.success === false) return false;

        if (res.completed === true) return true;

        const nextQuestion =
            typeof res.question === "string"
                ? res.question
                : res.question?.question;

        return (

            typeof nextQuestion === "string" &&

            Boolean(nextQuestion.trim()) &&

            res.currentQuestion !== null &&

            Number.isInteger(Number(res.currentQuestion)) &&

            Number(res.currentQuestion) === currentIndex + 1
        );
    };


    // Auto submit

    useEffect(() => {

        if (
            timeLeft !== 0 ||
            loading ||
            !timerActive ||
            submittingRef.current ||
            !interviewData?.interviewId ||
            !questionText
        ) return;


        const autoSubmit = async () => {

            submittingRef.current = true;

            setTimerActive(false);

            setLoading(true);

            setCodeOpen(false);

            stopMic();


            const finalAnswer =
                answer.trim() ||
                "No answer provided. Time over.";


            try {

                await speakText(
                    "Time is up. Submitting your answer now."
                );

                if (!mountedRef.current) return;


                const res = await submitAnswer({

                    interviewId: interviewData.interviewId,

                    answer: finalAnswer
                });


                if (!mountedRef.current) return;


                if (!isValidResponse(res)) {

                    throw new Error("Invalid submission response");
                }


                const feedbackText =
                    typeof res.feedback?.feedback === "string"
                        ? res.feedback.feedback
                        : "";


                // Interview completed

                if (res.completed === true) {

                    setFeedback(
                        feedbackText ? res.feedback : null
                    );

                    await new Promise(
                        (r) => setTimeout(r, 700)
                    );

                    if (!mountedRef.current) return;

                    await speakText(

                        feedbackText ||

                        "Great job! Your interview is complete. Preparing your report now."
                    );

                    if (!mountedRef.current) return;

                    navigate(
                        `/interview/${interviewData.interviewId}/report`
                    );

                    return;
                }


                // Current question feedback

                setFeedback(
                    feedbackText ? res.feedback : null
                );

                await new Promise(
                    (r) => setTimeout(r, 700)
                );

                if (!mountedRef.current) return;

                await speakText(

                    feedbackText ||

                    "Noted your answer. Let's move to the next question."
                );

                if (!mountedRef.current) return;


                // Next question

                setQuestion(res.question);

                setCurrentIndex(Number(res.currentQuestion));

                setAnswer("");

                setFeedback(null);


            } catch (error) {

                console.log(error);

                if (mountedRef.current) {

                    alert(
                        "Unable to confirm submission. Please refresh and check your interview progress."
                    );
                }

            } finally {

                submittingRef.current = false;

                if (mountedRef.current) {

                    setLoading(false);
                }
            }
        };

        autoSubmit();

    }, [timeLeft, timerActive]);


    // Manual submit

    const submit = async () => {

        if (
            !answer.trim() ||
            loading ||
            !timerActive ||
            timeLeft <= 0 ||
            submittingRef.current ||
            !interviewData?.interviewId ||
            !questionText
        ) return;


        submittingRef.current = true;

        setTimerActive(false);

        setLoading(true);

        setCodeOpen(false);

        stopMic();


        try {

            const res = await submitAnswer({

                interviewId: interviewData.interviewId,

                answer
            });


            if (!mountedRef.current) return;


            if (!isValidResponse(res)) {

                throw new Error("Invalid submission response");
            }


            const feedbackText =
                typeof res.feedback?.feedback === "string"
                    ? res.feedback.feedback
                    : "";


            // Interview completed

            if (res.completed === true) {

                setFeedback(
                    feedbackText ? res.feedback : null
                );

                await new Promise(
                    (r) => setTimeout(r, 700)
                );

                if (!mountedRef.current) return;

                await speakText(

                    feedbackText ||

                    "Great job! Your interview is complete. Preparing your report now."
                );

                if (!mountedRef.current) return;

                navigate(
                    `/interview/${interviewData.interviewId}/report`
                );

                return;
            }


            // Current question feedback

            setFeedback(
                feedbackText ? res.feedback : null
            );

            await new Promise(
                (r) => setTimeout(r, 700)
            );

            if (!mountedRef.current) return;

            await speakText(

                feedbackText ||

                "Noted your answer. Let's move to the next question."
            );

            if (!mountedRef.current) return;


            // Next question

            setQuestion(res.question);

            setCurrentIndex(Number(res.currentQuestion));

            setAnswer("");

            setFeedback(null);


        } catch (error) {

            console.log(error);

            if (mountedRef.current) {

                alert(
                    "Unable to confirm submission. Please refresh and check your interview progress."
                );
            }

        } finally {

            submittingRef.current = false;

            if (mountedRef.current) {

                setLoading(false);
            }
        }
    };


    // Missing interview data

    if (!interviewData?.interviewId) {

        return (

            <div className="min-h-screen flex items-center justify-center">

                <p className="text-red-500">

                    Interview not available.

                </p>

            </div>
        );
    }


    return (

        <div className="min-h-screen bg-white flex items-center justify-center p-3 sm:p-5">

            {codeOpen && (

                <CodeEditor

                    onClose={() => setCodeOpen(false)}

                    onSubmitCode={handleSubmitCode}

                />
            )}


            <motion.div

                initial={{ opacity: 0, y: 20 }}

                animate={{ opacity: 1, y: 0 }}

                transition={{ duration: 0.4 }}

                className="w-full max-w-5xl bg-[#0E1016] border border-white/10 rounded-2xl sm:rounded-[24px] overflow-hidden shadow-[0_0_60px_rgba(255,255,255,.03)] grid lg:grid-cols-[36%_64%]"

            >


                {/* Left */}

                <div className="flex flex-col border-b lg:border-b-0 lg:border-r border-white/8 p-4 sm:p-5 gap-3">


                    {/* AI Video */}

                    <div className="relative rounded-xl overflow-hidden bg-black aspect-video">

                        <video

                            src={videoSource}

                            ref={aiVideoRef}

                            muted

                            playsInline

                            preload="auto"

                            loop

                            onClick={() => {

                                if (
                                    !isAIPlaying &&
                                    !loading &&
                                    !submittingRef.current
                                ) {

                                    speakText(questionText);
                                }
                            }}

                            className="w-full h-full object-cover cursor-pointer"

                        />


                        {isAIPlaying && (

                            <div className="absolute bottom-2 left-2 flex items-center gap-1.5 bg-black/60 backdrop-blur-sm rounded-full px-2.5 py-1">

                                <div className="flex gap-0.5 items-end h-3">

                                    {[1, 2, 3].map((i) => (

                                        <motion.div

                                            key={i}

                                            className="w-0.5 bg-white rounded-full"

                                            animate={{
                                                height: [
                                                    "4px",
                                                    "12px",
                                                    "4px"
                                                ]
                                            }}

                                            transition={{
                                                duration: 0.6,
                                                repeat: Infinity,
                                                delay: i * 0.15
                                            }}

                                        />

                                    ))}

                                </div>

                                <span className="text-[10px] text-white/80">

                                    AI Speaking

                                </span>

                            </div>

                        )}

                    </div>


                    {/* Subtitle */}

                    <div className="min-h-[52px] flex items-center">

                        <AnimatePresence>

                            {subtitle && (

                                <motion.div

                                    initial={{ opacity: 0, y: 4 }}

                                    animate={{ opacity: 1, y: 0 }}

                                    exit={{ opacity: 0 }}

                                    className="w-full rounded-xl bg-white/5 border border-white/8 px-3 py-2"

                                >

                                    <p className="text-xs text-white/65 leading-relaxed text-center">

                                        {subtitle}

                                    </p>

                                </motion.div>

                            )}

                        </AnimatePresence>

                    </div>


                    {/* User Video */}

                    <div className="relative rounded-xl overflow-hidden bg-[#17181E] border border-white/8 aspect-video flex items-center justify-center">

                        {cameraOn ? (

                            <>

                                <video

                                    ref={userVideoRef}

                                    autoPlay

                                    muted

                                    playsInline

                                    className="w-full h-full object-cover scale-x-[-1]"

                                />

                                <div className="absolute top-2 left-2 bg-black/60 backdrop-blur-sm rounded-full px-2 py-0.5">

                                    <span className="text-[10px] text-white/70">

                                        You

                                    </span>

                                </div>

                            </>

                        ) : (

                            <div className="flex flex-col items-center gap-2">

                                <div className="w-14 h-14 rounded-full bg-white/10 border border-white/15 flex items-center justify-center">

                                    <span className="text-2xl font-bold text-white">

                                        {userName.charAt(0).toUpperCase()}

                                    </span>

                                </div>

                                <span className="text-xs text-white/35">

                                    {userName.split(" ")[0]}

                                </span>

                            </div>

                        )}

                    </div>


                    {/* Controls */}

                    <div className="flex flex-col items-center gap-1.5 pt-1">

                        <div className="flex items-center justify-center gap-3">


                            {/* Microphone Button */}

                            <motion.button

                                onClick={toggleMic}

                                whileHover={{ scale: 1.08 }}

                                whileTap={{ scale: 0.93 }}

                                disabled={
                                    isAIPlaying ||
                                    loading ||
                                    !timerActive ||
                                    timeLeft <= 0
                                }

                                className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all ${
                                    showMicon

                                        ? "bg-white/10 border-white/15 text-white"

                                        : "bg-red-500/20 border-red-500/30 text-red-400"
                                }`}

                            >

                                {showMicon

                                    ? <FiMic size={15} />

                                    : <FiMicOff size={15} />

                                }

                            </motion.button>


                            {/* Camera Button */}

                            <motion.button

                                whileHover={{ scale: 1.08 }}

                                whileTap={{ scale: 0.93 }}

                                onClick={toggleCamera}

                                className={`w-10 h-10 rounded-xl flex items-center justify-center border transition-all ${
                                    cameraOn

                                        ? "bg-white/10 border-white/15 text-white"

                                        : "bg-white/5 border-white/10 text-white/45 hover:text-white/70"
                                }`}

                            >

                                {cameraOn

                                    ? <FiCamera size={15} />

                                    : <FiCameraOff size={15} />

                                }

                            </motion.button>


                            {/* Code Button */}

                            <motion.button

                                whileHover={{ scale: 1.08 }}

                                whileTap={{ scale: 0.93 }}

                                onClick={() => setCodeOpen(true)}

                                disabled={
                                    loading ||
                                    !timerActive ||
                                    timeLeft <= 0
                                }

                                className="w-10 h-10 rounded-xl flex items-center justify-center border bg-white/5 border-white/10 text-white/45 hover:text-white hover:border-white/20 transition-all"

                            >

                                <FiCode size={15} />

                            </motion.button>

                        </div>


                        <div className="min-h-[14px] flex items-center justify-center">

                            {micOn && isAIPlaying && (

                                <span className="text-[10px] text-red-400/80">

                                    Mic paused — AI is speaking

                                </span>

                            )}

                        </div>

                        <span className="text-[10px] text-white/35 text-center">

                            Coding question? Use{" "}

                            <FiCode

                                size={9}

                                className="inline -mt-0.5"

                            />

                            {" "}to write &amp; add code

                        </span>

                    </div>

                </div>


                {/* Right */}

                <div className="flex flex-col p-4 sm:p-6 min-w-0">

                    <div className="flex items-start justify-between mb-4">

                        <div>

                            <h2 className="text-base sm:text-lg font-semibold text-white">

                                AI Interview

                            </h2>

                            <div className="flex items-center gap-2 text-zinc-500 text-xs mt-0.5">

                                <FiClock size={11} />

                                <span>

                                    {question?.difficulty}

                                </span>

                            </div>

                        </div>

                        <div className="flex flex-col items-end gap-1.5 min-w-[110px]">

                            <Timer

                                timeLeft={timeLeft}

                                totalTime={getTimer(question)}

                            />

                        </div>

                    </div>


                    {/* Question */}

                    <motion.div

                        initial={{ opacity: 0 }}

                        animate={{ opacity: 1 }}

                        className="relative overflow-hidden rounded-xl bg-[#17181E] border border-white/8 p-4 sm:p-5 mb-4"

                    >

                        <div className="absolute inset-0 bg-gradient-to-br from-white/[0.04] via-transparent to-transparent pointer-events-none" />

                        <div className="relative flex items-center gap-2.5 mb-3">

                            <div className="w-8 h-8 rounded-lg bg-white text-black flex items-center justify-center shrink-0">

                                <FiMessageSquare size={14} />

                            </div>

                            <p className="text-xs text-zinc-500">

                                Question {currentIndex + 1}

                            </p>

                        </div>

                        <p className="relative text-white text-sm sm:text-base leading-7">

                            {questionText || "Question not available."}

                        </p>

                    </motion.div>


                    {/* Progress */}

                    <div className="mb-3">

                        <div className="flex justify-between text-[10px] text-white/35 mb-1">

                            <span>Progress</span>

                            <span>

                                {currentIndex + 1}/{interviewData.totalQuestions}

                            </span>

                        </div>

                        <div className="w-full h-1 rounded-full bg-white/10 overflow-hidden">

                            <div

                                className="h-full bg-white rounded-full transition-all duration-500"

                                style={{
                                    width: `${progress}%`
                                }}

                            />

                        </div>

                    </div>


                    {/* Answer */}

                    <div className="flex-1 flex flex-col min-h-0">

                        <label className="text-xs font-medium text-zinc-400 mb-1.5">

                            Your Answer

                        </label>

                        <textarea

                            onChange={(e) =>
                                setAnswer(e.target.value)
                            }

                            value={answer}

                            rows={5}

                            readOnly={
                                loading ||
                                !timerActive ||
                                timeLeft <= 0
                            }

                            onKeyDown={(e) => {

                                if (
                                    e.ctrlKey &&
                                    e.key === "Enter"
                                ) {

                                    e.preventDefault();

                                    submit();
                                }
                            }}

                            placeholder="Write your answer here… or speak if mic is on"

                            className="flex-1 w-full rounded-xl bg-[#17181E] border border-white/8 p-4 text-sm text-white outline-none resize-none focus:border-white/25 transition placeholder-white/20"

                        />

                    </div>


                    {/* Feedback */}

                    <div className="mt-3 min-h-[0px]">

                        <AnimatePresence>

                            {feedback && (

                                <motion.div

                                    initial={{
                                        opacity: 0,
                                        y: 6
                                    }}

                                    animate={{
                                        opacity: 1,
                                        y: 0
                                    }}

                                    exit={{
                                        opacity: 0,
                                        y: 6
                                    }}

                                    className="rounded-xl border border-green-500/20 bg-green-500/5 p-4 max-h-40 overflow-y-auto"

                                >

                                    <p className="text-xs uppercase tracking-widest text-green-400 mb-2">

                                        AI Feedback

                                    </p>

                                    <p className="text-sm text-zinc-300 leading-6">

                                        {feedback.feedback}

                                    </p>

                                </motion.div>

                            )}

                        </AnimatePresence>

                    </div>


                    {/* Submit */}

                    <div className="flex items-center justify-between mt-4 pt-3 border-t border-white/8">

                        <span className="text-xs text-zinc-600 hidden sm:block">

                            Press{" "}

                            <span className="mx-1 rounded bg-white/10 px-1.5 py-0.5 text-white text-[10px]">

                                Ctrl+Enter

                            </span>

                            to Submit

                        </span>

                        <motion.button

                            whileHover={{ scale: 1.02 }}

                            whileTap={{ scale: 0.98 }}

                            onClick={submit}

                            disabled={
                                loading ||
                                !answer.trim() ||
                                !timerActive ||
                                timeLeft <= 0
                            }

                            className="ml-auto h-10 min-w-[150px] justify-center px-5 rounded-xl bg-white text-black text-sm font-semibold flex items-center gap-2 disabled:opacity-40 transition"

                        >

                            {loading ? (

                                <>

                                    <div className="w-3.5 h-3.5 rounded-full border-2 border-black border-t-transparent animate-spin" />

                                    Submitting...

                                </>

                            ) : (

                                <>

                                    Submit Answer

                                    <FiArrowRight size={15} />

                                </>

                            )}

                        </motion.button>

                    </div>

                </div>

            </motion.div>

        </div>

    );
}

export default Step2interview;
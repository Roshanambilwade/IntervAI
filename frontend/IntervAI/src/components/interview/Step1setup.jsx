import React, { useState, useRef } from "react";
import { motion } from "motion/react";

import {
    FiArrowLeft,
    FiArrowRight,
    FiBriefcase,
    FiCheck,
    FiCheckCircle,
    FiFileText,
    FiUploadCloud
} from "react-icons/fi";

import { useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";

import { useCoins } from "../../apis/user.api";
import api from "../../utils/axios";
import { setResume } from "../../redux/resumeSlice";
import { startInterview } from "../../apis/interview.api";


function Step1setup({ user, setUser }) {

    const navigate = useNavigate();
    const dispatch = useDispatch();

    const { resume } = useSelector((state) => state.resume);

    const [role, setRole] = useState("");
    const [type, setType] = useState("technical");
    const [useResume, setUseResume] = useState(!!resume);

    const [file, setFile] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [starting, setStarting] = useState(false);

    // Prevent simultaneous requests
    const requestRef = useRef(false);


    // Upload resume

    const uploadResume = async () => {

        if (
            requestRef.current ||
            uploading ||
            starting
        ) return;

        if (!file) {

            alert("Please select a PDF");

            return;
        }


        // PDF validation

        if (
            !file.name.toLowerCase().endsWith(".pdf") ||
            (file.type && file.type !== "application/pdf")
        ) {

            alert("Please select a valid PDF file.");

            return;
        }

        if (file.size === 0) {

            alert("The selected PDF file is empty.");

            return;
        }

        if (file.size > 5 * 1024 * 1024) {

            alert("PDF file size must not exceed 5 MB.");

            return;
        }


        // Validate coin balance

        const availableCoins = Number(user?.interviewCoin);

        if (
            !Number.isFinite(availableCoins) ||
            availableCoins < 10
        ) {

            alert(
                "Not enough Interview Coins. You need 10 coins to upload a resume."
            );

            return;
        }


        requestRef.current = true;

        try {

            setUploading(true);

            const coinResponse = await useCoins({

                coins: 10,

                action: "resume-scorer"
            });


            if (!coinResponse) {

                alert(
                    "Unable to confirm coin deduction. Please refresh and check your balance."
                );

                return;
            }


            if (!coinResponse.success) {

                alert(

                    coinResponse.message ||

                    "Coin deduction failed. Please check your balance."

                );

                return;
            }


            // Update balance only if response is valid

            if (
                coinResponse.interviewCoin != null &&
                Number.isFinite(
                    Number(coinResponse.interviewCoin)
                ) &&
                Number(coinResponse.interviewCoin) >= 0
            ) {

                setUser((prev) => ({

                    ...prev,

                    interviewCoin: Number(
                        coinResponse.interviewCoin
                    )
                }));
            }


            const formData = new FormData();

            formData.append("resume", file);


            const response = await api.post(

                "/api/resume/upload",

                formData
            );


            if (
                response?.data?.success === false ||
                !response?.data?.data
            ) {

                throw new Error("Resume data not received");
            }


            dispatch(setResume(response.data.data));

            setFile(null);


        } catch (error) {

            console.log(error);

            alert(

                error.response?.data?.message ||

                "Resume upload failed. Please check your coin balance before retrying."
            );


        } finally {

            requestRef.current = false;

            setUploading(false);
        }
    };


    // Start interview

    const start = async () => {

        if (
            requestRef.current ||
            starting ||
            uploading
        ) return;


        if (!role.trim()) {

            alert("Please enter your target role.");

            return;
        }


        if (useResume && !resume) {

            alert("Please upload your resume.");

            return;
        }


        // Validate coin balance

        const availableCoins = Number(user?.interviewCoin);

        if (
            !Number.isFinite(availableCoins) ||
            availableCoins < 30
        ) {

            alert(
                "Not enough Interview Coins. You need 30 coins to start an interview."
            );

            return;
        }


        requestRef.current = true;

        try {

            setStarting(true);


            const response = await startInterview({

                role: role.trim(),

                type,

                useResume,

                resume: useResume ? resume : {}
            });


            // Validate interview API response

            if (!response) {

                alert(
                    "Unable to confirm interview creation. Please check your interview history."
                );

                return;
            }


            if (
                !response.success ||
                !response.interviewId
            ) {

                alert(

                    response.message ||

                    "Failed to start interview."
                );

                return;
            }


            const coinResponse = await useCoins({

                coins: 30,

                action: "start-interview"
            });


            if (!coinResponse) {

                alert(
                    "Unable to confirm coin deduction. Please refresh and check your balance."
                );

                return;
            }


            if (!coinResponse.success) {

                alert(

                    coinResponse.message ||

                    "Coin deduction failed. Please check your balance."
                );

                return;
            }


            // Update balance only if response is valid

            if (
                coinResponse.interviewCoin != null &&
                Number.isFinite(
                    Number(coinResponse.interviewCoin)
                ) &&
                Number(coinResponse.interviewCoin) >= 0
            ) {

                setUser((prev) => ({

                    ...prev,

                    interviewCoin: Number(
                        coinResponse.interviewCoin
                    )
                }));
            }


            navigate(`/interview/${response.interviewId}`);


        } catch (error) {

            console.log(error);

            alert(

                error.response?.data?.message ||

                "Failed to start interview."
            );


        } finally {

            requestRef.current = false;

            setStarting(false);
        }
    };


    return (

        <div className="min-h-screen bg-white flex items-center justify-center p-3 sm:p-5">

            <motion.div

                initial={{ opacity: 0, y: 25 }}

                animate={{ opacity: 1, y: 0 }}

                transition={{ duration: 0.45 }}

                className="w-full max-w-4xl bg-[#0E1016] border border-white/10 rounded-2xl sm:rounded-[24px] overflow-hidden grid lg:grid-cols-[40%_60%] shadow-[0_0_60px_rgba(255,255,255,.03)]"

            >


                {/* Left Section */}

                <div className="p-5 sm:p-7 border-b lg:border-b-0 lg:border-r border-white/5 flex flex-col justify-start gap-4">

                    <div>


                        {/* Back Button */}

                        <div

                            onClick={() => {

                                if (requestRef.current) return;

                                navigate("/dashboard");
                            }}

                            className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 cursor-pointer text-zinc-300"

                        >

                            <FiArrowLeft size={12} />

                            <span className="text-xs text-zinc-300">

                                Back

                            </span>

                        </div>


                        <h2 className="mt-4 text-xl sm:text-2xl font-bold text-white leading-snug">

                            Welcome back,

                            <br />

                            {user?.name}

                        </h2>


                        <p className="mt-2 text-xs sm:text-sm leading-6 text-zinc-400">

                            Practice realistic AI interviews,
                            receive instant feedback, and improve
                            before your next job interview.

                        </p>

                    </div>


                    {/* Interview Features */}

                    <div className="space-y-2 sm:space-y-3">

                        {[

                            "Personalized AI Questions",

                            "Resume Based Interview",

                            "Detailed Performance Report",

                            "Real Interview Experience"

                        ].map((item, index) => (

                            <motion.div

                                key={index}

                                whileHover={{ x: 4 }}

                                className="flex items-center gap-3 rounded-xl border border-white/5 bg-white/[0.03] p-3"

                            >

                                <div className="w-7 h-7 shrink-0 rounded-lg bg-white flex items-center justify-center">

                                    <FiCheck

                                        className="text-black"

                                        size={13}

                                    />

                                </div>


                                <span className="text-xs sm:text-sm text-zinc-300">

                                    {item}

                                </span>

                            </motion.div>

                        ))}

                    </div>

                </div>


                {/* Right Section */}

                <div className="p-5 sm:p-7 flex flex-col">

                    <div>

                        <h2 className="text-lg sm:text-xl font-semibold text-white">

                            Start Interview

                        </h2>

                        <p className="mt-1 text-xs text-zinc-500">

                            Configure your interview preferences.

                        </p>

                    </div>


                    {/* Interview Configuration */}

                    <div className="mt-5 flex-1 space-y-4 overflow-y-auto">


                        {/* Target Role */}

                        <div>

                            <label className="text-xs font-medium text-zinc-400">

                                Target Role

                            </label>


                            <div className="mt-1.5 relative">

                                <FiBriefcase

                                    className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500"

                                    size={14}

                                />


                                <input

                                    type="text"

                                    onChange={(e) =>
                                        setRole(e.target.value)
                                    }

                                    value={role}

                                    disabled={uploading || starting}

                                    placeholder="Backend Developer"

                                    className="w-full h-11 rounded-xl bg-[#17181E] border border-white/10 pl-10 pr-4 text-sm text-white outline-none focus:border-white/30 transition"

                                />

                            </div>

                        </div>


                        {/* Interview Type */}

                        <div>

                            <label className="text-xs font-medium text-zinc-400">

                                Interview Type

                            </label>


                            <div className="mt-1.5 flex rounded-xl bg-[#17181E] p-1 border border-white/10">

                                {["technical", "hr"].map((item) => (

                                    <button

                                        key={item}

                                        onClick={() => setType(item)}

                                        disabled={uploading || starting}

                                        className={`flex-1 h-9 rounded-lg text-xs sm:text-sm font-medium capitalize transition-all ${

                                            type === item

                                                ? "bg-white text-black"

                                                : "text-zinc-400 hover:text-white"
                                        }`}

                                    >

                                        {item}

                                    </button>

                                ))}

                            </div>

                        </div>


                        {/* Resume Toggle */}

                        <div className="rounded-xl border border-white/10 bg-[#17181E] p-4">

                            <div className="flex items-center justify-between">

                                <div>

                                    <h2 className="text-sm font-medium text-white">

                                        Use Resume

                                    </h2>


                                    <p className="mt-0.5 text-xs text-zinc-500">

                                        AI will personalize questions
                                        using your resume.

                                    </p>

                                </div>


                                <button

                                    onClick={() =>
                                        setUseResume(!useResume)
                                    }

                                    disabled={uploading || starting}

                                    role="switch"

                                    aria-checked={useResume}

                                    aria-label="Use Resume"

                                    className={`relative shrink-0 w-12 h-7 rounded-full transition ${

                                        useResume

                                            ? "bg-white"

                                            : "bg-zinc-700"
                                    }`}

                                >

                                    <div

                                        className={`absolute top-0.5 w-6 h-6 rounded-full bg-black transition-all ${

                                            useResume

                                                ? "left-[22px]"

                                                : "left-0.5"
                                        }`}

                                    />

                                </button>

                            </div>

                        </div>


                        {/* Existing Resume */}

                        {resume && useResume && (

                            <motion.div

                                initial={{ opacity: 0 }}

                                animate={{ opacity: 1 }}

                                className="rounded-xl border border-green-500/20 bg-green-500/5 p-4"

                            >

                                <div className="flex items-center gap-3">

                                    <div className="w-9 h-9 shrink-0 rounded-lg bg-green-500 flex items-center justify-center">

                                        <FiFileText

                                            size={15}

                                            className="text-white"

                                        />

                                    </div>


                                    <div className="flex-1 min-w-0">

                                        <h4 className="text-sm font-semibold text-white">

                                            Resume Ready{" "}

                                            {resume?.suggestedRole && (

                                                <span className="text-gray-400">

                                                    ({resume.suggestedRole})

                                                </span>
                                            )}

                                        </h4>


                                        <p className="text-xs text-zinc-400">

                                            Resume detected successfully.

                                        </p>

                                    </div>


                                    <FiCheckCircle

                                        size={18}

                                        className="text-green-400 shrink-0"

                                    />

                                </div>

                            </motion.div>

                        )}


                        {/* Resume Upload */}

                        {useResume && (

                            <motion.div

                                initial={{ opacity: 0 }}

                                animate={{ opacity: 1 }}

                                className="rounded-xl border-2 border-dashed border-white/10 bg-[#17181E] p-4"

                            >

                                <label className="cursor-pointer flex flex-col items-center">

                                    <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center">

                                        <FiUploadCloud

                                            size={20}

                                            className="text-black"

                                        />

                                    </div>


                                    <h3 className="mt-3 text-sm font-semibold text-white">

                                        Upload Resume

                                    </h3>


                                    <p className="mt-1 text-xs text-zinc-500 text-center">

                                        {resume

                                            ? "Resume detected. Upload a new resume anytime to update your interview questions."

                                            : "Upload your resume to generate personalized interview questions."

                                        }

                                    </p>


                                    <input

                                        type="file"

                                        className="hidden"

                                        accept=".pdf"

                                        disabled={uploading || starting}

                                        onChange={(e) => {

                                            if (e.target.files[0]) {

                                                setFile(e.target.files[0]);
                                            }

                                            e.target.value = "";
                                        }}

                                    />

                                </label>


                                {/* Selected File */}

                                {file && (

                                    <div className="mt-4">

                                        <div className="rounded-lg bg-black/20 border border-white/10 p-2.5">

                                            <p className="text-xs text-zinc-300 truncate">

                                                {file.name}

                                            </p>

                                        </div>


                                        <button

                                            onClick={uploadResume}

                                            disabled={uploading || starting}

                                            className="mt-3 w-full h-10 rounded-xl bg-white text-black text-sm font-semibold hover:opacity-90 transition disabled:opacity-60"

                                        >

                                            {uploading

                                                ? "Uploading..."

                                                : "Upload (10 coins)"

                                            }

                                        </button>

                                    </div>

                                )}

                            </motion.div>

                        )}

                    </div>


                    {/* Start Interview Button */}

                    <motion.button

                        onClick={start}

                        whileHover={{ scale: 1.01 }}

                        whileTap={{ scale: 0.98 }}

                        disabled={

                            !role.trim() ||

                            starting ||

                            uploading ||

                            (useResume && !resume)
                        }

                        className="mt-5 h-12 rounded-xl bg-white text-black text-sm font-semibold flex items-center justify-center gap-2 disabled:opacity-40 transition"

                    >

                        {starting ? (

                            "Starting Interview..."

                        ) : (

                            <>

                                Start Interview

                                <FiArrowRight size={15} />

                            </>

                        )}

                    </motion.button>

                </div>

            </motion.div>

        </div>
    );
}

export default Step1setup;
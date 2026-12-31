import React, { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { getInterview } from "../apis/interview.api";
import Step3report from "../components/interview/step3report";


function InterviewReport({ user, setUser }) {

    const { id } = useParams();

    const [loading, setLoading] = useState(true);
    const [report, setReport] = useState(null);

    const navigate = useNavigate();

    useEffect(() => {

        const fetchReport = async () => {

            try {

                const response = await getInterview(id);

                const data = response?.interview;

                if (!data) {
                    alert("Failed to fetch interview report.");
                    return;
                }

                if (data.status !== "completed") {

                    navigate(`/interview/${id}`, {
                        replace: true
                    });

                    return;
                }

                setReport(data);

            } catch (error) {

                console.log(error);
                alert("Failed to fetch interview report.");

            } finally {

                setLoading(false);
            }
        };

        fetchReport();

    }, [id, navigate]);


    if (loading) {

        return (

            <div className="min-h-screen bg-[#07000F] flex items-center justify-center">

                <div className="w-12 h-12 rounded-full border-4 border-white/20 border-t-white animate-spin" />

            </div>
        );
    }

    if (!report) return null;


    return (

        <Step3report
            user={user}
            setUser={setUser}
            report={report}
        />

    );
}

export default InterviewReport;
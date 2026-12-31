import React from 'react'
import Home from './pages/Home'
import Dashboard from './pages/Dashboard'
import {Routes,Route,Navigate } from 'react-router-dom'
import { useState,useEffect } from 'react'
import { getCurrUser } from './apis/user.api.js'
import Scorer from './pages/Scorer'
import { useDispatch } from 'react-redux'
import { getResume } from './apis/resume.api.js'
import { setResume } from './redux/resumeSlice.js'
import ResumeBuilder from './pages/ResumeBuilder.jsx'
import InterviewReport from './pages/InterviewReport.jsx'
import InterviewPage from './pages/InterviewPage.jsx'
import IntervStart from './pages/IntervStart.jsx'



const App = () => {
  const[user,setUser] = useState(null)
  const[loading,setLoading] = useState(true)
  const dispatch = useDispatch()

  useEffect(()=>{
    const getUser = async()=>{
      const data = await getCurrUser()
      setUser(data?.user)
      setLoading(false)

    }
    getUser()
  },[])

  useEffect(() => {
    const getResumeData = async () => {
        const result = await getResume();
        dispatch(setResume(result?.data));
    };

    getResumeData();
}, []);


  if(loading){
    return(
        <div className="fixed top-0 left-0 w-full z-[9999]">
            <div className="h-1 bg-black animate-pulse w-full" />
        </div>
    )
}

  return (
    <>
    <Routes>
  <Route
    path="/"
    element={
      user ? <Navigate to="/dashboard" replace /> : <Home setUser={setUser} />
    }
  />

  <Route
    path="/dashboard"
    element={
      user ? (
        <Dashboard user={user} setUser={setUser} />
      ) : (
        <Navigate to="/" replace />
      )
    }
  />
  <Route
    path="/scorer"
    element={
      user ? (
        <Scorer user={user} setUser={setUser} />
      ) : (
        <Navigate to="/" replace />
      )
    }
  />

  <Route
    path="/resume"
    element={
      user ? (
        <ResumeBuilder user={user} setUser={setUser} />
      ) : (
        <Navigate to="/" replace />
      )
    }
  />

  <Route
    path="/interview"
    element={
        user
            ? <IntervStart user={user} setUser={setUser} />
            : <Navigate to="/" replace />
    }
/>

<Route
    path="/interview/:id"
    element={
        user
            ? <InterviewPage user={user} setUser={setUser} />
            : <Navigate to="/" replace />
    }
/>

<Route
    path="/interview/:id/report"
    element={
        user
            ? <InterviewReport user={user} setUser={setUser} />
            : <Navigate to="/" replace />
    }
/>
</Routes>
    
    </>
  )
}

export default App
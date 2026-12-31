import express from "express"
import cors from "cors"
import dotenv from "dotenv"
import { connectDB } from "./config/db.js"
import resumeRouter from "./routes/resume.route.js"

dotenv.config()
const app = express()

app.use(express.json());

const port = process.env.PORT || 8002

app.get("/",(req,res)=>{
    res.send("resume service")
})
app.use("/",resumeRouter)


app.listen(port, ()=>{
    console.log(`resume service listeing on port ${port}`)
    connectDB()
})

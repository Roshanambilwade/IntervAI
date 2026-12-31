import express from "express"
import cors from "cors"
import dotenv from "dotenv"
 import { connectDB } from "./config/db.js"
import interviewRouter from "./routes/interview.route.js"

dotenv.config()
const app = express()

app.use(express.json());

const port = process.env.PORT || 8003

app.get("/",(req,res)=>{
    res.send("interview service")
})

app.use("/",interviewRouter)


app.listen(port, ()=>{
    console.log(`interview service listeing on port ${port}`)
    connectDB()
})

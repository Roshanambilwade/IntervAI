import express from "express"
import cors from "cors"
import dotenv from "dotenv"
import { connectDB } from "./config/db.js"
import authRouter from "./routes/auth.routes.js"
import cookieParser from "cookie-parser"

dotenv.config()
const app = express()

app.use(express.json());
app.use(cookieParser())

const port = process.env.PORT || 8001

app.get("/",(req,res)=>{
    res.send("auth service")
})
app.use("/",authRouter)

app.listen(port, ()=>{
    console.log(`auth service listeing on port ${port}`)
    connectDB()
})

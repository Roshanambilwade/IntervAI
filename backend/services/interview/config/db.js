import mongoose from "mongoose"

export const connectDB = async()=>{
    try{
        await mongoose.connect(process.env.MONGO_URL)
        console.log("interview-database connected")
    }
    catch(e){
        console.log(`error is ${e}`)
    }
}
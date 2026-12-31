import api from "../utils/axios.js"

export const getCurrUser = async()=>{
    try{
    const response = await api.get("/api/me")
    return response.data
    }
    catch(e){
        
        return null
    }
}
export const useCoins = async (data) => {
    
        const response = await api.post("/api/auth/use-coins", data);
        return response.data;
    
};
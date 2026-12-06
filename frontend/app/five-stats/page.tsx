'use client'
import { fiveStatsApi } from '@/lib/api';
import React, { useEffect, useState } from 'react'

export default function FiveStatsPage() {
    const [count,setCount] = useState<number|null>(null);
    const[error,setError] = useState(false);
    const[shopId,setShopId] = useState('')
    function loadCount(){
        setError(false)
        fiveStatsApi .getScheduledCount() 
        .then((data)=>setCount(data.count))
        .catch(()=>setError(true))
    }
    useEffect(()=>{
        loadCount()
    },[])
    async function loadShop(){
        try{
            const response = await fetch('http://localhost:3001/live-practice/shop?shopId=shop22')
            if(!response.ok) throw new Error('lỗi tải mã shop')
            const data = await response.json()
            setShopId(data.shopId) 
        }catch{
            alert('lỗi tải mã shop')
        }
    }
    
  return(
    
    <div>
        {error &&<p>lỗi tải lại</p>}
        {!error &&count ===null && <p>đang tải</p>}
        {!error &&count!==null&&<p>có {count} phiên ở trạng thái scheduled</p>}
        <button onClick={loadCount}>cập nhật </button>
        <button onClick={loadShop}>lấy mã shop</button>
        {shopId&&<p>mã shop: {shopId}</p>}
    </div>

  )
}

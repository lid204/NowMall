'use client'
import { livestreamsApi } from '@/lib/api';
import React, { useState } from 'react'

export default function page() {
   const [shop,setShop] = useState<{id:string,name:string}[]>([])
   
   async function loadShop(){
    try{
      const streams = await livestreamsApi.list();
      const shopById = new Map<string,string>()
      for(const stream of streams)
        if(stream.shop)
          shopById.set(stream.shop.id,stream.shop.name)
      const option = Array.from(shopById,([id,name])=>({id,name}))
      setShop(option)
    }catch{
      alert('looix') 
   }
   
   
  }
  return (
    <div>
        <h1>xem live theo shop</h1>
        <button onClick={loadShop}>tải lại mục</button>
        <select aria-label="Chọn shop" defaultValue="">
        <option value="">Chọn shop</option>
        {shop.map((shop) => (
          <option key={shop.id} value={shop.id}>{shop.name}</option>
        ))}
      </select>
    </div>
    
  )
}

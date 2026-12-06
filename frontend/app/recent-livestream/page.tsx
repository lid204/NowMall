'use client'
import React, { useState } from 'react'
type RecentLivestream = {
  id: string;
  title: string;
  endedAt: string | null;
};
export default function page() {
    const[streams,setStreams] = useState<RecentLivestream[]>([])
    async function loadStreams(){
        try{
            const response = await fetch('http://localhost:3001/recent-livestream/list')
            if(!response.ok) throw new Error('lỗi tải')
            const data:RecentLivestream[] = await response.json()
        setStreams(data)
        }catch{
            alert('lỗi')
        }
    }   
    
  return (
    <div>
        <h1>các phiên live đã kết thúc</h1>

        <button onClick={loadStreams}>Tải lại ds</button>
        <ol>
            {streams.map((streams)=>(
                <li key={streams.id}>{streams.title}</li>
            ))}
        </ol>
    </div>
  )
}

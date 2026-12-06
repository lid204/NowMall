'use client'
import React, { useEffect, useState } from 'react'

export default function page() {
    const [livestreams, setLivestreams] = useState<any[]>([])
    const [title, setTitle] = useState('')
    useEffect(()=>{
        fetch('http://localhost:3001/live-practice')
        .then((r)=>r.json())
        .then((data)=>setLivestreams(Array.isArray(data) ? data : data.data??[]))
    },[])
    const handleCreate = async(e:any)=>{
        e.preventDefault()
        const res = await fetch('http://localhost:3001/live-practice',{
            method:'POST',
            headers:{
                'Content-Type':'application/json'
            },
            body:JSON.stringify({ title })
        })
        const newItem = await res.json()
        setLivestreams([...livestreams, newItem])
        setTitle('')
    }
    const handleUpdate = async(id:string, status:string)=>{
        const res = await fetch(`http://localhost:3001/live-practice/${id}`,{
            method:'PATCH',
            headers:{
                'Content-Type':'application/json'
            },
            body:JSON.stringify({ status })
        })
        const updatedItem = await res.json()
        setLivestreams(livestreams.map(item=>item.id===id?updatedItem:item))
    }
  return (
    <div>
        <h1>Practice Livestreams</h1>
        <form onSubmit={handleCreate}>
            <input type="text" value={title} onChange={(e)=>setTitle(e.target.value)} placeholder='Title' required/>
            <button type='submit'>Create</button>
        </form>
        <table border={1}>
            <thead>
                <tr>
                    <th>ID</th>
                    <th>Title</th>
                    <th>Status</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                {livestreams.map((stream) => (
                    <tr key={stream.id}>
                        <td>{stream.id}</td>
                        <td>{stream.title}</td>
                        <td>{stream.status}</td>
                        <td>
                            <button onClick={() => handleUpdate(stream.id, 'LIVE')}>Activate</button>
                            <button onClick={() => handleUpdate(stream.id, 'ENDED')}>Deactivate</button>
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
  )
}

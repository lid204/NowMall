'use client'
import React, { useEffect, useState } from 'react'

export default function page() {
    const[cate,setCate]= useState<any[]>([])
    const[name,setName]= useState('')
    useEffect(()=>{
        fetch('http://localhost:3001/categories')
        .then((r)=>r.json())
        .then((data)=>setCate(Array.isArray(data)?data:data.data??[]))
    },[])
    const handleSubmit = async(e:React.FormEvent)=>{
        e.preventDefault()
        const res = await fetch('http://localhost:3001/categories',{
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({name})
        })
        const newCate = await res.json()
        setCate((prev)=>[newCate,...prev])
        setName('')
    }
    const handleDelete = async(id:string)=>{
        const res = await fetch(`http://localhost:3001/categories/${id}`,{
            method:'DELETE'
        })
        const deletedCate = await res.json()
        setCate((prev)=>prev.filter((c)=>c.id!==deletedCate.id))
    }
  return (
    <div>
        <form onSubmit={handleSubmit}>
            <input type='text' value={name} onChange={(e)=>setName(e.target.value)}/>
            <button type='submit'>Thêm</button>
        </form>
        <table border={1}>
            <thead>
                <tr>
                    <th>ID</th>
                    <th>Name</th>
                    <th>Actions</th>
                </tr>
            </thead>
            <tbody>
                {cate.map((c) => (
                    <tr key={c.id}>
                        <td>{c.id}</td>
                        <td>{c.name}</td>
                        <td>
                            <button onClick={() => handleDelete(c.id)}>Xóa</button>
                        </td>
                    </tr>
                ))}
            </tbody>
        </table>
    </div>
  )
}

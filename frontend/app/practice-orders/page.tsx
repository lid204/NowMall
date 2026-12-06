'use client'
import React, { useEffect, useState } from 'react'

export default function page() {
    const[orders,setOrders] = useState<any[]>([])
    const[products,setProducts] = useState<any[]>([])
    const[productId,setProId] = useState('')
    const[quanlity,setQuan] = useState(1)
    useEffect(()=>{
        fetch('http://localhost:3001/orders-practice')
        .then((r)=>r.json())
        .then((data)=>setOrders(Array.isArray(data)?data:[]))
        fetch('http://localhost:3001/products')
        .then((r)=>r.json())
        .then((res)=>{
            const list = Array.isArray(res)?res:res.data??[]
            setProducts(list)
            if(list[0])setProId(list[0].id)
        })
    },[])
    const handleSubmit = async(e:React.FormEvent)=>{
        e.preventDefault();
        const res = await fetch('http://localhost:3001/orders-practice',{
            method:'POST',
            headers:{'Content-Type':'application/json'},
            body:JSON.stringify({productId,quanlity:quanlity})
        })
        const data=await res.json()
        if(!res.ok) return alert('lỗi đặt')
            setOrders((prev)=>[data,...prev])

    }
  return (
    <div>
        <form onSubmit={handleSubmit}>
            <select value={productId} onChange={(e)=>setProId(e.target.value)}>
                {products.map((p)=>(
                    <option key={p.id} value={p.id}>{p.name}-{p.price}</option>
                ))}

            </select>
            <input type='number'
            min={1}
            value={quanlity}
            onChange={(e)=>setQuan(Number(e.target.value))}
            />
            <button type='submit'>Đặt</button>
        </form>
        <table border={1}>
                <thead>
                    <tr>
                        <th>mã </th>
                        <th>tổng tiền </th>
                        <th>trạng thái</th>
                    </tr>
                </thead>
                <tbody>
                    {orders.map((o)=>(
                        <tr>
                            <td>{o.id}</td>
                            <td>{o.totalAmount}</td>
                            <td>{o.status}</td>
                        </tr>
                    ))}
                </tbody>
        </table>
    </div>
  )
}

'use client'
import React, { useEffect, useState } from 'react'

export default function page() {
    const [product,setPro] = useState<any[]>([])
    const [load,setload] = useState(true)
    const [name, setName] = useState('');
    const [price, setPrice] = useState('');
    const [stock, setStock] = useState('');
    const handleSubmit = async(e:React.FormEvent)=>{
        e.preventDefault()
        try{
            const res = await fetch('http://localhost:3001/products/practice',{
                method:'POST',
                headers:{'Content-Type':'application/json'},
                body: JSON.stringify({
                    shopId: product[0]?.shopId || product[0]?.shop?.id,
                    categoryId: product[0]?.categoryId || product[0]?.category?.id,
                    name,
                    price,
                }),
            })
            const newItem = await res.json();
            setPro((prev) => [newItem, ...prev]); // Đẩy dòng mới lên đầu bảng ngay lập tức
            setName('');
            setPrice('');
            setStock('');
            }catch (error) {
                console.log('Lỗi thêm:', error);
        }
    }
    const handleDelete = async(id:string)=>{
        try{
            const res = await fetch(`http://localhost:3001/products/practice/${id}`,{
                method:`DELETE`,
            })
            if(!res.ok) throw new Error('xoá thất bại')
                setPro((prev)=>prev.filter((item)=>item.id!==id))
        }catch(Error){
            console.log('lỗi xoá')
        }
    }
    const handleupdatePractice = async(item:any)=>{
        const newPrice = Number(item.price) +10000
        try{
            const res= await fetch(`http://localhost:3001/products/practice/${item.id}`,{
                method:`PATCH`,
                headers: {'Content-Type': 'application/json'},
                body:JSON.stringify({name:item.name,price:newPrice})
            })
            const updated = await res.json()
            setPro((prev)=>prev.map((p)=>(p.id===item.id?updated:p)))
        }catch(Error){
            console.log('lỗi')
        }
    }
    useEffect(()=>{
        const fetchpro = async() => {
            try{
                const res = await fetch('http://localhost:3001/products')
                const data = await res.json()
                setPro(Array.isArray(data)?data:data.data??[])
            }catch(error){
                console.log('loi',error)
            }finally{
                setload(false)
            }
        }
        fetchpro();
    },[])
  return (
    <div>
        <form onSubmit={handleSubmit}>
            <input placeholder='tên sp' value={name} onChange={(e)=>setName(e.target.value)}/>
            <input placeholder='giá' value={price}onChange={(e)=>setPrice(e.target.value)}/>
            <input placeholder='tồn kho' value={stock}onChange={(e)=>setStock(e.target.value)}/>
            <button type='submit'>Thêm</button>
        </form>
        <table border={1}>
            <thead>
                <tr>
                    <th>Mã</th>
                    <th>tên</th>
                    <th>giá</th>
                </tr>
            </thead>
            <tbody>
                {product.map((item)=>(
                    <tr key={item.id} >
                        <td>{item.id}</td>
                         <td>{item.name}</td>
                          <td>{item.price}</td>
                          <td>
                            <button type="button" onClick={()=>handleDelete(item.id)}>xoá</button>
                            <button type="button" onClick={()=>handleupdatePractice(item)}>+10k</button>
                          </td>
                    </tr>
                ))}
                
            </tbody>
        </table>
    </div>
  )
}

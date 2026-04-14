import React, { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, PhoneIncoming, Plus, Trash2, Edit2, LogOut } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import io from 'socket.io-client';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || `http://${window.location.hostname}:5000`;

const Dashboard = () => {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [showIncoming, setShowIncoming] = useState(null);
  const socketRef = useRef(null);

  useEffect(() => {
    fetchRooms();
    
    // Connect Admin Socket
    socketRef.current = io(SERVER_URL);
    socketRef.current.on('connect', () => {
       socketRef.current.emit('admin-connect');
    });

    socketRef.current.on('incoming-ring', (data) => {
       setShowIncoming(data); // { roomId, roomName, socketId }
    });

    socketRef.current.on('ring-answered', (answeredRoomId) => {
       if (showIncoming && showIncoming.roomId === answeredRoomId) {
          setShowIncoming(null);
       }
    });

    return () => {
       if (socketRef.current) socketRef.current.disconnect();
    };
  }, [showIncoming]);

  const fetchRooms = async () => {
    try {
      const res = await fetch(`${SERVER_URL}/api/rooms`);
      const data = await res.json();
      setRooms(data);
    } catch (e) {
      console.error('Failed to fetch rooms', e);
    }
  };

  const handleCreateRoom = async () => {
    const roomName = prompt("Enter a name for the new room (e.g. 'Conference A'):");
    if (!roomName) return;

    const roomId = Math.random().toString(36).substring(2, 8);
    try {
      const res = await fetch(`${SERVER_URL}/api/rooms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: roomId, name: roomName })
      });
      if (res.ok) fetchRooms();
    } catch (e) {
      console.error('Error creating room', e);
    }
  };

  const handleRename = async (e, id, oldName) => {
    e.stopPropagation();
    const newName = prompt(`Rename room '${oldName}' to:`, oldName);
    if (!newName || newName === oldName) return;

    try {
      await fetch(`${SERVER_URL}/api/rooms/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName })
      });
      fetchRooms();
    } catch (err) {
      console.error(err);
    }
  };

  const handleDelete = async (e, id, name) => {
    e.stopPropagation();
    if (!window.confirm(`Are you absolutely sure you want to delete room '${name}'?`)) return;

    try {
      await fetch(`${SERVER_URL}/api/rooms/${id}`, {
         method: 'DELETE'
      });
      fetchRooms();
    } catch (err) {
       console.error(err);
    }
  };

  const handleLogout = () => {
     localStorage.removeItem('admin_token');
     navigate('/login');
  };

  const answerCall = () => {
     if (showIncoming) {
       navigate(`/room/${showIncoming.roomId}`);
       setShowIncoming(null);
     }
  };

  return (
    <div style={{ display: 'flex', height: '100vh', width: '100vw' }}>
      
      {/* Sidebar: Room History */}
      <div style={{ width: '300px', background: 'rgba(255,255,255,0.02)', borderRight: '1px solid var(--glass-border)', display: 'flex', flexDirection: 'column' }}>
        <div style={{ padding: '1.5rem', borderBottom: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
           <h2 style={{ fontSize: '1.25rem', margin: 0 }}>Room History</h2>
           <button onClick={handleLogout} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }} title="Logout">
              <LogOut size={20} />
           </button>
        </div>
        
        <div style={{ flex: 1, overflowY: 'auto', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
           {rooms.length === 0 ? (
             <p style={{ textAlign: 'center', marginTop: '2rem' }}>No rooms created yet.</p>
           ) : (
             rooms.map(room => (
               <div 
                  key={room.id}
                  onClick={() => navigate(`/room/${room.id}`)}
                  style={{
                     padding: '1rem', background: 'rgba(255,255,255,0.03)', border: '1px solid var(--glass-border)',
                     borderRadius: '0.5rem', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '0.5rem',
                     transition: 'background 0.2s'
                  }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.03)'}
               >
                 <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                   <strong style={{ color: '#fff', fontSize: '1.1rem' }}>{room.name}</strong>
                   <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>ID: {room.id}</span>
                 </div>
                 
                 <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem' }}>
                    <button 
                       className="btn-icon" 
                       onClick={(e) => handleRename(e, room.id, room.name)}
                       style={{ padding: '0.35rem', background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', borderRadius: '0.25rem' }}
                    >
                      <Edit2 size={14} />
                    </button>
                    <button 
                       className="btn-icon" 
                       onClick={(e) => handleDelete(e, room.id, room.name)}
                       style={{ padding: '0.35rem', background: 'rgba(239, 68, 68, 0.2)', border: 'none', color: 'var(--danger)', borderRadius: '0.25rem' }}
                    >
                      <Trash2 size={14} />
                    </button>
                 </div>
               </div>
             ))
           )}
        </div>
      </div>

      {/* Main Content Area */}
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '2rem' }}>
         <motion.div 
           initial={{ opacity: 0, scale: 0.95 }}
           animate={{ opacity: 1, scale: 1 }}
           className="glass-panel"
           style={{ textAlign: 'center', maxWidth: '500px', width: '100%' }}
         >
           <Mic size={48} color="var(--accent)" style={{ marginBottom: '1.5rem' }} />
           <h1 style={{ marginBottom: '0.5rem' }}>Admin Dashboard</h1>
           <p style={{ marginBottom: '2rem' }}>Manage your personal calling spaces. Create persistent rooms that never expire.</p>
           
           <button className="btn btn-primary" onClick={handleCreateRoom} style={{ width: '100%', fontSize: '1.1rem' }}>
             <Plus size={20} />
             Add New Room
           </button>
         </motion.div>
      </div>

      {/* Incoming Call Overlay */}
      <AnimatePresence>
        {showIncoming && (
           <motion.div 
             initial={{ opacity: 0, y: 50, scale: 0.9 }}
             animate={{ opacity: 1, y: 0, scale: 1 }}
             exit={{ opacity: 0, y: 50, scale: 0.9 }}
             style={{
               position: 'fixed', bottom: '2rem', right: '2rem', zIndex: 50,
               background: 'rgba(15, 23, 42, 0.95)', backdropFilter: 'blur(16px)',
               border: '1px solid var(--accent)', borderRadius: '1rem',
               padding: '1.5rem', boxShadow: '0 20px 40px rgba(0,0,0,0.5)',
               width: '320px', display: 'flex', flexDirection: 'column', gap: '1rem'
             }}
           >
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                 <div style={{ 
                    width: '50px', height: '50px', borderRadius: '50%', background: 'rgba(16, 185, 129, 0.2)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    animation: 'pulse 2s infinite'
                 }}>
                    <PhoneIncoming size={24} color="var(--success)" />
                 </div>
                 <div>
                    <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#fff' }}>Incoming Call</h3>
                    <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--text-muted)' }}>From: {showIncoming.roomName || showIncoming.roomId}</p>
                 </div>
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                 <button className="btn btn-primary" onClick={answerCall} style={{ flex: 1, background: 'var(--success)', color: '#fff' }}>Accept</button>
                 <button className="btn btn-danger" onClick={() => setShowIncoming(null)} style={{ padding: '0.75rem' }}>Ignore</button>
              </div>
           </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Dashboard;

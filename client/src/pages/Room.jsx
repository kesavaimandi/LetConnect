import React, { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import io from 'socket.io-client';
import { Mic, MicOff, PhoneOff, Copy, Check, LockOpen, Lock, Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';
import Participant from '../components/Participant';

const SERVER_URL = import.meta.env.VITE_SERVER_URL || `http://${window.location.hostname}:5000`;

const Room = () => {
  const { roomId } = useParams();
  const navigate = useNavigate();
  
  const isAdmin = localStorage.getItem('admin_token') !== null;
  
  const [localStream, setLocalStream] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [status, setStatus] = useState('Initializing...');
  const [copied, setCopied] = useState(false);
  
  // Mesh Data
  const [roomInfo, setRoomInfo] = useState({ name: 'Loading', limit: 2 });
  const [displayName, setDisplayName] = useState('');
  const [isJoined, setIsJoined] = useState(false); // Controls pre-join name gate
  const [peersData, setPeersData] = useState([]); // Array of remote participants
  const [joinBlocked, setJoinBlocked] = useState(false); // Playback block

  const socketRef = useRef();
  const peersRef = useRef({}); // Mapping socketId -> RTCPeerConnection
  const pendingCandidates = useRef({}); // socketId -> Array of candidates

  useEffect(() => {
    fetch(`${SERVER_URL}/api/rooms/${roomId}`)
      .then(res => {
         if(!res.ok) throw new Error('Not found');
         return res.json();
      })
      .then(data => {
         setRoomInfo(data);
         const savedName = localStorage.getItem('guest_name') || '';
         
         if (isAdmin) {
            setDisplayName('Admin');
            setIsJoined(true);
         } else {
            setDisplayName(savedName);
            setStatus('Needs Identity');
         }
      })
      .catch(() => {
         const savedName = localStorage.getItem('guest_name') || '';
         setRoomInfo({ name: 'Private Room', limit: 2 });
         
         if (isAdmin) {
            setDisplayName('Admin');
            setIsJoined(true);
         } else {
            setDisplayName(savedName);
            setStatus('Needs Identity');
         }
      });
  }, [roomId, isAdmin]);

  useEffect(() => {
    if (!isJoined) return;

    let stream = null;

    const init = async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        setLocalStream(stream);
        setStatus('Connecting to network...');
        
        socketRef.current = io(SERVER_URL);
        
        socketRef.current.on('connect', () => {
          socketRef.current.emit('join-room', { roomId, name: displayName, isAdmin });
        });

        socketRef.current.on('room-full', () => {
          alert('Room is currently at full capacity.');
          navigate('/');
        });

        // 1. You joined, server sends you all existing people to call
        socketRef.current.on('all-users', async (existingUsers) => {
          setStatus('Connected to Mesh');
          
          existingUsers.forEach(async (user) => {
             const pc = createPeerConnection(user.socketId, stream, user);
             try {
                const offer = await pc.createOffer();
                await pc.setLocalDescription(offer);
                socketRef.current.emit('signal-offer', { 
                   target: user.socketId, 
                   caller: socketRef.current.id, 
                   callerName: displayName, 
                   isAdmin, 
                   offer 
                });
             } catch (e) {
                console.error("Failed creating offer for", user.socketId);
             }
          });
        });

        // 2. Someone else joined after you. They will send you an offer.
        socketRef.current.on('user-joined', (user) => {
           createPeerConnection(user.socketId, stream, user);
        });

        socketRef.current.on('signal-offer', async ({ caller, callerName, isAdmin: callerIsAdmin, offer }) => {
          let pc = peersRef.current[caller];
          if (!pc) {
             pc = createPeerConnection(caller, stream, { name: callerName, isAdmin: callerIsAdmin });
          }
          
          try {
            await pc.setRemoteDescription(new RTCSessionDescription(offer));
            flushCandidates(caller);
            
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            socketRef.current.emit('signal-answer', { 
               target: caller, 
               caller: socketRef.current.id, 
               answer 
            });
          } catch (err) {
             console.error('Error handling offer', err);
          }
        });

        socketRef.current.on('signal-answer', async ({ caller, answer }) => {
          const pc = peersRef.current[caller];
          if (pc) {
             try {
               await pc.setRemoteDescription(new RTCSessionDescription(answer));
               flushCandidates(caller);
             } catch (err) {
               console.error('Error handling answer', err);
             }
          }
        });

        socketRef.current.on('signal-ice-candidate', async ({ caller, candidate }) => {
          const pc = peersRef.current[caller];
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(candidate));
            } catch (err) {}
          } else {
            if (!pendingCandidates.current[caller]) pendingCandidates.current[caller] = [];
            pendingCandidates.current[caller].push(candidate);
          }
        });

        socketRef.current.on('user-disconnected', (disconnectedSocketId) => {
          if (peersRef.current[disconnectedSocketId]) {
            peersRef.current[disconnectedSocketId].close();
            delete peersRef.current[disconnectedSocketId];
            delete pendingCandidates.current[disconnectedSocketId];
          }
          setPeersData(prev => prev.filter(p => p.socketId !== disconnectedSocketId));
        });

        socketRef.current.on('user-muted', ({ socketId, isMuted }) => {
           setPeersData(prev => prev.map(p => 
              p.socketId === socketId ? { ...p, isMuted } : p
           ));
        });

      } catch (err) {
        setStatus('Failed to access microphone.');
      }
    };

    init();

    return () => cleanup();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, navigate, isAdmin, isJoined]);

  const createPeerConnection = (targetSocketId, myStream, userMeta) => {
     const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
     });
     
     peersRef.current[targetSocketId] = pc;
     
     // Add placeholder into state immediately
     setPeersData(prev => {
        if (prev.find(p => p.socketId === targetSocketId)) return prev;
        return [...prev, { socketId: targetSocketId, name: userMeta.name, isAdmin: userMeta.isAdmin, stream: null, isMuted: false }];
     });

     myStream.getTracks().forEach(track => {
        pc.addTrack(track, myStream);
     });

     pc.onicecandidate = (event) => {
        if (event.candidate) {
           socketRef.current.emit('signal-ice-candidate', { 
              target: targetSocketId, 
              caller: socketRef.current.id, 
              candidate: event.candidate 
           });
        }
     };

     pc.ontrack = (event) => {
        setPeersData(prev => prev.map(p => {
           if (p.socketId === targetSocketId) {
              return { ...p, stream: event.streams[0] };
           }
           return p;
        }));
     };

     pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
           setPeersData(prev => prev.filter(p => p.socketId !== targetSocketId));
           if (peersRef.current[targetSocketId]) {
              peersRef.current[targetSocketId].close();
              delete peersRef.current[targetSocketId];
           }
        }
     };

     return pc;
  };

  const flushCandidates = async (socketId) => {
     const candidates = pendingCandidates.current[socketId] || [];
     const pc = peersRef.current[socketId];
     if (pc) {
        for (const candidate of candidates) {
           try { await pc.addIceCandidate(new RTCIceCandidate(candidate)); } catch (e) {}
        }
     }
     pendingCandidates.current[socketId] = [];
  };

  const cleanup = () => {
     if (socketRef.current) socketRef.current.disconnect();
     Object.values(peersRef.current).forEach(pc => pc.close());
     peersRef.current = {};
     if (localStream) localStream.getTracks().forEach(track => track.stop());
  };

  // UI Handlers
  const toggleMute = () => {
    if (localStream) {
      const audioTrack = localStream.getAudioTracks()[0];
      audioTrack.enabled = !audioTrack.enabled;
      const newMutedState = !audioTrack.enabled;
      
      setIsMuted(newMutedState);
      
      if (socketRef.current) {
         socketRef.current.emit('toggle-mute', { roomId, isMuted: newMutedState });
      }
    }
  };

  const endCall = () => {
    cleanup();
    if (isAdmin) {
      navigate('/');
    } else {
      // For guests, we don't navigate to home (which is protected)
      // Instead we show a local rejoin screen
      setStatus('Call ended.');
    }
  };

  const copyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  
  const toggleRoomLimit = async () => {
     const newLimit = roomInfo.limit > 2 ? 2 : 10;
     try {
        const res = await fetch(`${SERVER_URL}/api/rooms/${roomId}/limit`, {
           method: 'PUT',
           headers: { 'Content-Type': 'application/json' },
           body: JSON.stringify({ limit: newLimit })
        });
        const data = await res.json();
        setRoomInfo(prev => ({ ...prev, limit: data.limit }));
     } catch(e) {
        console.error("Failed changing limit");
     }
  };

  const attemptAutoplayRecovery = () => {
     // A trick to allow audio globally across all participant components
     document.querySelectorAll('audio').forEach(el => el.play().catch(()=>{}));
     setJoinBlocked(false);
  };

  // --- Render Call Ended / Rejoin Gate (For Guests) ---
  if (status === 'Call ended.' && !isAdmin) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="glass-panel" style={{ maxWidth: '400px', width: '100%', textAlign: 'center' }}>
          <h2 style={{ marginBottom: '1.5rem' }}>Call Ended</h2>
          <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>You have left the conversation.</p>
          <button 
            className="btn btn-primary animate-pulse" 
            onClick={() => window.location.reload()} 
            style={{ width: '100%', fontSize: '1.1rem' }}
          >
            Rejoin Call
          </button>
        </motion.div>
      </div>
    );
  }

  // --- Render Pre-Join Gate ---
  if (!isJoined && status === 'Needs Identity') {
     return (
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
           <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="glass-panel" style={{ maxWidth: '400px', width: '100%', textAlign: 'center' }}>
              <h2>Join Conference</h2>
              <p style={{ color: 'var(--text-muted)', marginBottom: '2rem' }}>This room allows multiple users. Please enter your name to join.</p>
              <input 
                 type="text" 
                 value={displayName} 
                 onChange={e => setDisplayName(e.target.value)} 
                 placeholder="Your Name"
                 style={{ width: '100%', padding: '1rem', borderRadius: '0.5rem', background: 'rgba(255,255,255,0.05)', border: '1px solid var(--glass-border)', color: '#fff', marginBottom: '1rem' }}
                 onKeyDown={e => { 
                    if(e.key === 'Enter' && displayName.trim()) {
                       localStorage.setItem('guest_name', displayName.trim());
                       setIsJoined(true);
                    } 
                 }}
              />
              <button disabled={!displayName.trim()} className="btn btn-primary" onClick={() => {
                 localStorage.setItem('guest_name', displayName.trim());
                 setIsJoined(true);
              }} style={{ width: '100%' }}>
                 Enter Room
              </button>
           </motion.div>
        </div>
     );
  }

  // --- Main Mesh UI ---
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', padding: '2rem' }}>
      
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem' }}>
         <div>
            <h1 style={{ fontSize: '1.5rem', margin: 0 }}>{roomInfo.name}</h1>
            <span style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>Status: {status}</span>
         </div>
         {isAdmin && (
            <button className="btn btn-secondary" onClick={toggleRoomLimit}>
               {roomInfo.limit > 2 ? <LockOpen size={16} /> : <Lock size={16} />}
               Limit: {roomInfo.limit > 2 ? 'Up to 10' : '2 Users'}
            </button>
         )}
      </div>

      {/* Conference Grid */}
      <div style={{ 
         flex: 1, 
         display: 'grid', 
         gap: '1rem',
         gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
         alignContent: 'start'
      }}>
         {/* Local User */}
         {localStream && (
            <Participant 
               stream={localStream} 
               name={displayName} 
               isAdmin={isAdmin} 
               isLocal={true} 
               isMuted={isMuted} 
            />
         )}

         {/* Remote Users */}
         {peersData.length === 0 && localStream && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.02)', border: '1px dashed var(--glass-border)', borderRadius: '1rem', minHeight: '150px' }}>
               <span style={{ color: 'var(--text-muted)' }}>Waiting for others...</span>
            </div>
         )}
         {peersData.map(peer => (
            <Participant 
               key={peer.socketId}
               stream={peer.stream}
               name={peer.name}
               isAdmin={peer.isAdmin}
               isLocal={false}
               isMuted={peer.isMuted}
            />
         ))}
      </div>

      {/* Autoplay Recovery Block */}
      {joinBlocked && (
         <div style={{ textAlign: 'center', padding: '1rem' }}>
            <button className="btn btn-primary animate-pulse" onClick={attemptAutoplayRecovery}>Click to Play Audio</button>
         </div>
      )}

      {/* Bottom Controls */}
      <div style={{ display: 'flex', justifyContent: 'center', gap: '1rem', marginTop: '2rem', padding: '1rem', background: 'rgba(0,0,0,0.3)', borderRadius: '1rem', border: '1px solid var(--glass-border)' }}>
         <button onClick={toggleMute} className="btn btn-icon" style={{ background: isMuted ? 'rgba(239, 68, 68, 0.1)' : 'rgba(255,255,255,0.1)', color: isMuted ? 'var(--danger)' : 'white', border: `1px solid ${isMuted ? 'rgba(239, 68, 68, 0.2)' : 'var(--glass-border)'}` }}>
            {isMuted ? <MicOff size={24} /> : <Mic size={24} />}
         </button>
         <button onClick={endCall} className="btn btn-icon" style={{ background: 'var(--danger)', color: 'white' }}>
            <PhoneOff size={24} />
         </button>
         {isAdmin && (
            <button onClick={copyLink} className="btn-icon" style={{ background: 'rgba(255,255,255,0.1)', color: 'white', border: 'none', marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', borderRadius: '0.75rem' }}>
               {copied ? <Check size={16} color="var(--success)" /> : <Copy size={16} />}
               <span style={{ fontSize: '0.875rem' }}>{copied ? 'Copied URL' : 'Copy Room Link'}</span>
            </button>
         )}
      </div>
    </div>
  );
};

export default Room;

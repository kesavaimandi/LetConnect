import React, { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Shield } from 'lucide-react';
import { motion } from 'framer-motion';

const Participant = ({ stream, name, isAdmin, isLocal, isMuted }) => {
  const audioRef = useRef(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const reqRef = useRef();

  useEffect(() => {
    if (audioRef.current && stream && !isLocal) {
      audioRef.current.srcObject = stream;
    }
  }, [stream, isLocal]);

  useEffect(() => {
    if (!stream || stream.getAudioTracks().length === 0) return;

    let audioCtx;
    
    // VAD Setup
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AudioContext();
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.4;
      
      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);

      const checkVolume = () => {
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          sum += dataArray[i];
        }
        const average = sum / bufferLength;

        if (average > 15) {
          setIsSpeaking(true);
        } else {
          setIsSpeaking(false);
        }

        reqRef.current = requestAnimationFrame(checkVolume);
      };

      checkVolume();
    } catch (err) {
      console.warn("AudioContext setup failed (expected if autoplay restricted initially)", err);
    }

    return () => {
      if (reqRef.current) cancelAnimationFrame(reqRef.current);
      if (audioCtx && audioCtx.state !== 'closed') audioCtx.close();
    };
  }, [stream]);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      style={{
        background: 'rgba(255,255,255,0.05)',
        border: '1px solid var(--glass-border)',
        borderRadius: '1rem',
        padding: '1.5rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '1rem',
        transition: 'all 0.15s ease',
        boxShadow: isSpeaking && !isMuted ? '0 0 20px rgba(16, 185, 129, 0.5), inset 0 0 10px rgba(16, 185, 129, 0.2)' : 'none',
        borderColor: isSpeaking && !isMuted ? 'var(--success)' : 'var(--glass-border)'
      }}
    >
      {!isLocal && <audio ref={audioRef} autoPlay playsInline style={{ display: 'none' }} />}
      
      <div style={{ position: 'relative' }}>
        <div style={{
          width: '60px', height: '60px', borderRadius: '50%',
          background: 'rgba(0,0,0,0.3)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: '1.5rem', fontWeight: 'bold', color: '#fff',
          border: `2px solid ${isSpeaking && !isMuted ? 'var(--success)' : 'rgba(255,255,255,0.2)'}`
        }}>
          {name ? name.substring(0, 2).toUpperCase() : '?'}
        </div>
        
        {isMuted && (
          <div style={{
            position: 'absolute', bottom: -5, right: -5,
            background: 'var(--danger)', padding: '0.25rem', borderRadius: '50%'
          }}>
            <MicOff size={12} color="#fff" />
          </div>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        {isAdmin && <Shield size={14} color="var(--accent)" />}
        <span style={{ fontSize: '0.9rem', fontWeight: '500', color: '#fff' }}>
          {name || 'Guest'} {isLocal && '(You)'}
        </span>
      </div>
    </motion.div>
  );
};

export default Participant;

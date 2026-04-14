import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { LogIn, Mic } from 'lucide-react';

const Home = () => {
  const [code, setCode] = useState('');
  const navigate = useNavigate();

  const handleJoin = (e) => {
    e.preventDefault();
    if (code.trim().length === 6) {
      navigate(`/room/${code.trim()}`);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      
      {/* Subtle Admin Link */}
      <div style={{ position: 'absolute', top: '1.5rem', right: '1.5rem' }}>
        <button 
          onClick={() => navigate('/login')}
          style={{ 
            background: 'rgba(255,255,255,0.05)', 
            border: '1px solid var(--glass-border)', 
            color: 'var(--text-muted)', 
            padding: '0.5rem 1rem', 
            borderRadius: '2rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            fontSize: '0.875rem'
          }}
        >
          <LogIn size={16} />
          Admin Access
        </button>
      </div>

      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="glass-panel"
        style={{ maxWidth: '450px', width: '100%', textAlign: 'center', padding: '3rem 2rem' }}
      >
        <div style={{ 
          width: '80px', height: '80px', margin: '0 auto 2rem', 
          background: 'rgba(109, 179, 242, 0.1)', borderRadius: '2rem',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: '1px solid rgba(109, 179, 242, 0.2)'
        }}>
          <Mic size={40} color="var(--accent)" />
        </div>

        <h1 style={{ fontSize: '2.5rem', marginBottom: '1rem', fontWeight: '800', letterSpacing: '-0.02em' }}>
          Connect <span style={{ color: 'var(--accent)' }}>Now</span>
        </h1>
        <p style={{ color: 'var(--text-muted)', marginBottom: '2.5rem', fontSize: '1.1rem' }}>
          Enter your unique 6-digit code to join the private conference.
        </p>

        <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <input 
            type="text" 
            value={code}
            onChange={(e) => setCode(e.target.value.substring(0, 6))}
            placeholder="e.g. q3ab9r"
            maxLength={6}
            required
            style={{ 
              width: '100%', 
              padding: '1.25rem', 
              borderRadius: '1rem', 
              background: 'rgba(255,255,255,0.03)', 
              border: '1px solid var(--glass-border)', 
              color: '#fff', 
              fontSize: '1.25rem',
              textAlign: 'center',
              letterSpacing: '0.2em',
              textTransform: 'lowercase',
              outline: 'none',
              transition: 'border-color 0.2s'
            }}
            onFocus={(e) => e.target.style.borderColor = 'var(--accent)'}
            onBlur={(e) => e.target.style.borderColor = 'var(--glass-border)'}
          />
          <button 
            type="submit" 
            className="btn btn-primary" 
            style={{ 
              width: '100%', 
              padding: '1.25rem', 
              fontSize: '1.1rem',
              marginTop: '0.5rem'
            }}
          >
            Join Conversation
          </button>
        </form>
      </motion.div>
      
      <p style={{ marginTop: '2rem', color: 'var(--text-muted)', fontSize: '0.875rem' }}>
        Encryption and privacy guaranteed for all participants.
      </p>
    </div>
  );
};

export default Home;

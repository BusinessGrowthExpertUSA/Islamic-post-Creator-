/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useRef } from 'react';
import { GoogleGenAI, Type } from "@google/genai";
import { Search, Loader2, Download, Share2, Sparkles, BookOpen, Facebook, Copy, Check, Instagram, Twitter } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import html2canvas from 'html2canvas';

// Initialize Gemini API
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

interface VerseData {
  text: string;
  reference: string;
  image_prompt: string;
  fb_caption: string;
  hashtags: string[];
}

export default function App() {
  const [topic, setTopic] = useState('');
  const [loading, setLoading] = useState(false);
  const [verseData, setVerseData] = useState<VerseData | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  
  const cardRef = useRef<HTMLDivElement>(null);

  const [instagramMode, setInstagramMode] = useState(false);

  const generateContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return;

    setLoading(true);
    setError(null);
    setVerseData(null);
    setImageUrl(null);
    setCopied(false);

    const maxRetries = 3;
    let retryCount = 0;

    const attemptGeneration = async (): Promise<void> => {
      try {
        // 1. Generate Verse Data
        const textResponse = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: `Topic: ${topic}`,
          config: {
            systemInstruction: "You are an Islamic Content Creator. When a user gives a topic, find a relevant Quranic Verse or Hadith in Bengali. CRITICAL: Ensure the selection is UNIQUE and different each time, even for the same topic. Do not repeat the most common verses; explore various relevant parts of the Quran and Hadith. Output must be in JSON format with five fields: 'text': The Bengali translation. 'reference': The Surah name and Verse number. 'image_prompt': A detailed English prompt for a peaceful background (no people/faces). 'fb_caption': An engaging Bengali caption. 'hashtags': 5-7 relevant hashtags. Randomly vary the artistic style of the image_prompt (e.g., calligraphy, nature, architecture, abstract).",
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                text: { type: Type.STRING },
                reference: { type: Type.STRING },
                image_prompt: { type: Type.STRING },
                fb_caption: { type: Type.STRING },
                hashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ["text", "reference", "image_prompt", "fb_caption", "hashtags"],
            },
          },
        });

        const data = JSON.parse(textResponse.text || '{}') as VerseData;
        setVerseData(data);

        // 2. Generate Image
        const imageResponse = await ai.models.generateContent({
          model: 'gemini-2.5-flash-image',
          contents: {
            parts: [
              {
                text: `${data.image_prompt}. High resolution, cinematic lighting, peaceful atmosphere, Islamic aesthetic, no human figures.`,
              },
            ],
          },
          config: {
            imageConfig: {
              aspectRatio: "1:1",
            },
          },
        });

        let foundImageUrl = null;
        for (const part of imageResponse.candidates?.[0]?.content?.parts || []) {
          if (part.inlineData) {
            foundImageUrl = `data:image/png;base64,${part.inlineData.data}`;
            break;
          }
        }
        setImageUrl(foundImageUrl);

      } catch (err: any) {
        if (err?.status === 429 || err?.message?.includes('429') || err?.message?.includes('quota')) {
          if (retryCount < maxRetries) {
            retryCount++;
            const delay = Math.pow(2, retryCount) * 1000;
            console.log(`Quota exceeded. Retrying in ${delay}ms... (Attempt ${retryCount})`);
            await new Promise(resolve => setTimeout(resolve, delay));
            return attemptGeneration();
          } else {
            setError("API কোটা শেষ হয়ে গেছে (Quota Exceeded)। দয়া করে ১-২ মিনিট পর আবার চেষ্টা করুন।");
          }
        } else {
          console.error(err);
          setError("দুঃখিত, কোনো সমস্যা হয়েছে। আবার চেষ্টা করুন।");
        }
      } finally {
        setLoading(false);
      }
    };

    await attemptGeneration();
  };

  const handleShare = async () => {
    if (!verseData) return;
    const shareText = `${verseData.text}\n\n${verseData.reference}\n\n${verseData.fb_caption}\n\n${verseData.hashtags.join(' ')}`;
    
    if (navigator.share) {
      try {
        const shareData: ShareData = {
          title: 'Nur-e-Hidayat',
          text: shareText,
        };

        // Try to include the image if it exists and browser supports file sharing
        if (imageUrl && imageUrl.startsWith('data:image')) {
          try {
            const response = await fetch(imageUrl);
            const blob = await response.blob();
            const file = new File([blob], 'islamic-verse.png', { type: 'image/png' });
            
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
              shareData.files = [file];
            }
          } catch (e) {
            console.error('Error preparing image for share:', e);
          }
        }

        await navigator.share(shareData);
      } catch (err) {
        console.log('Error sharing:', err);
      }
    } else {
      navigator.clipboard.writeText(shareText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const shareToFacebook = () => {
    if (!verseData) return;
    const url = encodeURIComponent(window.location.href);
    const quote = encodeURIComponent(`${verseData.text}\n\n${verseData.fb_caption}`);
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${url}&quote=${quote}`, '_blank');
  };

  const shareToInstagram = async () => {
    if (!verseData) return;
    
    // 1. Copy caption and hashtags
    const text = `${verseData.fb_caption}\n\n${verseData.hashtags.join(' ')}`;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setInstagramMode(true);
    setTimeout(() => {
      setCopied(false);
      setInstagramMode(false);
    }, 5000);

    // 2. Trigger image download
    await downloadVerseCard();

    // 3. Open Instagram
    window.open('https://www.instagram.com/', '_blank');
  };

  const downloadVerseCard = async () => {
    if (!cardRef.current) return;
    setDownloading(true);
    try {
      const canvas = await html2canvas(cardRef.current, {
        useCORS: true,
        scale: 2,
        backgroundColor: null,
      });
      const link = document.createElement('a');
      link.download = `nur-e-hidayat-${topic || 'verse'}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    } catch (err) {
      console.error('Download error:', err);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0a0f0d] text-white font-sans selection:bg-[#10b981]/30 relative overflow-x-hidden">
      {/* Immersive Background */}
      <div className="fixed inset-0 pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,_rgba(16,185,129,0.05),_transparent_70%)]" />
        <div className="absolute top-0 left-0 w-full h-full opacity-[0.02]" 
             style={{ backgroundImage: 'url("https://www.transparenttextures.com/patterns/cubes.png")' }} />
      </div>
      
      {/* Header */}
      <header className="max-w-6xl mx-auto pt-10 px-6 flex justify-between items-center relative z-10">
        <motion.div 
          initial={{ x: -20, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          className="flex items-center gap-4"
        >
          <div className="w-14 h-14 bg-gradient-to-br from-[#10b981] to-[#0f766e] rounded-2xl flex items-center justify-center text-white shadow-xl shadow-[#10b981]/20 rotate-3 border border-white/10">
            <BookOpen size={28} />
          </div>
          <div>
            <h1 className="text-3xl font-serif italic font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-[#34d399] to-[#99f6e4]">Nur-e-Hidayat</h1>
            <p className="text-[10px] uppercase tracking-[0.4em] text-[#10b981]/60 font-black">Divine Guidance AI</p>
          </div>
        </motion.div>
        
        <motion.div 
          initial={{ x: 20, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          className="flex flex-col items-end"
        >
          <div className="px-3 py-1 bg-[#10b981]/10 border border-[#10b981]/20 rounded-full text-[10px] uppercase tracking-widest text-[#34d399] font-bold">Islamic Content Creator</div>
          <div className="flex items-center gap-2 mt-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] animate-pulse" />
            <div className="text-[11px] opacity-60 font-bold tracking-wide">Business Growth Expert</div>
          </div>
        </motion.div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-20 relative z-10">
        {/* Search Section */}
        <section className="mb-24 text-center">
          <motion.div
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="max-w-2xl mx-auto"
          >
            <h2 className="text-4xl md:text-5xl font-serif italic mb-8 text-white/90">আলোর পথে আপনার যাত্রা...</h2>
            
            <form onSubmit={generateContent} className="relative group">
              <div className="absolute -inset-2 bg-gradient-to-r from-[#10b981] to-[#14b8a6] rounded-[2rem] blur opacity-20 group-focus-within:opacity-40 transition duration-500"></div>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="একটি বিষয় লিখুন (ধৈর্য, ইবাদত, জান্নাত)..."
                className="relative w-full bg-white/5 backdrop-blur-xl border border-white/10 rounded-2xl px-10 py-7 pr-24 text-xl focus:outline-none focus:ring-2 focus:ring-[#10b981]/50 transition-all shadow-2xl placeholder:text-white/20"
              />
              <button
                type="submit"
                disabled={loading}
                className="absolute right-4 top-1/2 -translate-y-1/2 w-16 h-16 bg-gradient-to-br from-[#10b981] to-[#0d9488] text-white rounded-xl flex items-center justify-center hover:scale-105 transition-all active:scale-95 disabled:opacity-50 shadow-lg shadow-[#10b981]/30"
              >
                {loading ? <Loader2 className="animate-spin" size={28} /> : <Search size={28} />}
              </button>
            </form>
            
            <div className="mt-8 flex flex-wrap gap-3 justify-center">
              {['ধৈর্য', 'সাফল্য', 'দয়া', 'শান্তি', 'জান্নাত', 'জাহান্নাম', 'সালাত', 'ইবাদত', 'মা বাবা', 'রিজিক', 'তাকওয়া', 'শুকরিয়া', 'বিপদে ধৈর্য', 'জ্ঞান অন্বেষণ', 'পরিবার', 'দান'].map((t, i) => (
                <motion.button
                  key={t}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.1 + (i * 0.05) }}
                  onClick={() => setTopic(t)}
                  className={`text-xs px-5 py-2.5 rounded-full border transition-all duration-300 backdrop-blur-md ${
                    topic === t 
                    ? 'bg-[#10b981] text-white border-[#10b981] shadow-lg shadow-[#10b981]/20' 
                    : 'bg-white/5 text-white/60 border-white/10 hover:border-[#10b981]/50 hover:bg-white/10'
                  }`}
                >
                  {t}
                </motion.button>
              ))}
            </div>
          </motion.div>
        </section>

        {/* Result Section */}
        <AnimatePresence mode="wait">
          {error && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="p-8 bg-red-500/10 text-red-400 rounded-3xl text-center border border-red-500/20 backdrop-blur-sm max-w-md mx-auto"
            >
              <p className="font-bold text-lg mb-2">দুঃখিত!</p>
              <p className="opacity-80">{error}</p>
            </motion.div>
          )}

          {loading && !verseData && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col items-center justify-center py-32 gap-8"
            >
              <div className="relative w-24 h-24">
                <div className="absolute inset-0 border-4 border-[#10b981]/10 rounded-full" />
                <div className="absolute inset-0 border-4 border-t-[#10b981] rounded-full animate-spin" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <Sparkles className="text-[#10b981] animate-pulse" size={32} />
                </div>
              </div>
              <div className="text-center space-y-3">
                <p className="text-2xl font-serif italic text-[#34d399]">নূর-ই-হেদায়েত প্রস্তুত হচ্ছে...</p>
                <div className="flex justify-center gap-1">
                  {[0, 1, 2].map(i => (
                    <motion.div 
                      key={i}
                      animate={{ opacity: [0.2, 1, 0.2] }}
                      transition={{ repeat: Infinity, duration: 1, delay: i * 0.2 }}
                      className="w-2 h-2 bg-[#10b981] rounded-full"
                    />
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {verseData && (
            <motion.div
              key="result"
              initial={{ opacity: 0, y: 60 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -60 }}
              className="space-y-12"
            >
              {/* Verse Card Container for html2canvas */}
              <div className="relative group max-w-4xl mx-auto">
                <div className="absolute -inset-6 bg-gradient-to-b from-[#10b981]/10 to-transparent rounded-[4rem] blur-3xl opacity-0 group-hover:opacity-100 transition duration-1000"></div>
                
                <div 
                  ref={cardRef}
                  className="relative overflow-hidden rounded-[40px] bg-[#0a0f0d]"
                  style={{ boxShadow: '0 32px 64px -16px rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.05)' }}
                >
                  {/* Background Image Layer */}
                  <div className="aspect-square relative overflow-hidden">
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt="Background"
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                        crossOrigin="anonymous"
                      />
                    ) : (
                      <div className="w-full h-full bg-[#064e3b]/20 animate-pulse" />
                    )}
                    
                    {/* Gradient Overlays */}
                    <div className="absolute inset-0" style={{ background: 'linear-gradient(to top, rgba(0,0,0,1), rgba(0,0,0,0.4), transparent)' }} />
                    <div className="absolute inset-0" style={{ background: 'linear-gradient(to right, rgba(0,0,0,0.6), transparent, transparent)' }} />
                    
                    {/* Watermark (Bottom Center) */}
                    <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-1" style={{ opacity: 0.8 }}>
                      <div className="h-px w-12 mb-1" style={{ backgroundColor: 'rgba(255,255,255,0.3)' }} />
                      <span className="text-[11px] font-bold tracking-[0.25em] uppercase" style={{ color: 'rgba(255,255,255,0.9)', textShadow: '0 2px 4px rgba(0,0,0,0.5)' }}>@Business Growth Expert</span>
                    </div>

                    {/* Content Layer */}
                    <div className="absolute inset-0 p-10 md:p-14 flex flex-col justify-center items-center text-center z-20">
                      <motion.div
                        initial={{ y: 30, opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        transition={{ delay: 0.3 }}
                        className="flex flex-col items-center w-full"
                      >
                        <h3 className="text-2xl md:text-4xl font-serif leading-[1.6] mb-12 font-medium text-white px-4" style={{ textShadow: '0 4px 20px rgba(0,0,0,0.8), 0 0 40px rgba(0,0,0,0.4)' }}>
                          "{verseData.text}"
                        </h3>
                        
                        <div className="flex flex-col items-center gap-5">
                          <div className="w-14 h-14 rounded-full flex items-center justify-center" style={{ backgroundColor: 'rgba(16,185,129,0.25)', border: '1px solid rgba(16,185,129,0.4)', backdropFilter: 'blur(4px)' }}>
                            <BookOpen size={24} style={{ color: '#34d399' }} />
                          </div>
                          <span className="text-lg font-bold tracking-[0.15em] uppercase italic" style={{ color: 'rgba(255,255,255,1)', textShadow: '0 2px 8px rgba(0,0,0,0.6)' }}>
                            {verseData.reference}
                          </span>
                        </div>
                      </motion.div>
                    </div>
                  </div>
                </div>

                {/* Action Floating Bar */}
                <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-3 p-2 bg-white/5 backdrop-blur-2xl border border-white/10 rounded-2xl shadow-2xl z-40">
                  <button 
                    onClick={downloadVerseCard}
                    disabled={downloading}
                    className="flex items-center gap-2 px-6 py-3 bg-[#10b981] hover:bg-[#34d399] text-white rounded-xl text-sm font-bold transition-all active:scale-95 shadow-lg shadow-[#10b981]/20 disabled:opacity-50"
                  >
                    {downloading ? <Loader2 className="animate-spin" size={18} /> : <Download size={18} />}
                    <span>ডাউনলোড (লেখা সহ)</span>
                  </button>
                  <div className="w-px h-8 bg-white/10 mx-1" />
                  <button 
                    onClick={handleShare}
                    className="p-3 bg-white/5 hover:bg-white/10 rounded-xl transition-all text-white/80"
                    title="Share"
                  >
                    <Share2 size={20} />
                  </button>
                </div>
              </div>

              {/* Social Media & Caption Section */}
              <motion.div
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
                className="grid grid-cols-1 lg:grid-cols-3 gap-8 pt-12"
              >
                <div className="lg:col-span-2 bg-white/5 backdrop-blur-xl rounded-[32px] p-10 border border-white/10 shadow-2xl relative overflow-hidden group">
                  <div className="absolute -top-20 -right-20 w-64 h-64 bg-[#10b981]/5 rounded-full blur-3xl group-hover:bg-[#10b981]/10 transition-colors duration-700" />
                  
                  <div className="relative z-10">
                    <div className="flex items-center justify-between mb-8">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-[#1877F2]/10 rounded-xl flex items-center justify-center text-[#1877F2]">
                          <Facebook size={20} />
                        </div>
                        <h3 className="text-sm font-black uppercase tracking-[0.2em] text-white/40">Facebook Post</h3>
                      </div>
                      <button 
                        onClick={() => {
                          const text = `${verseData.fb_caption}\n\n${verseData.hashtags.join(' ')}`;
                          navigator.clipboard.writeText(text);
                          setCopied(true);
                          setTimeout(() => setCopied(false), 2000);
                        }}
                        className="px-4 py-2 bg-white/5 hover:bg-white/10 rounded-lg text-[10px] font-bold uppercase tracking-widest text-[#34d399] transition-all flex items-center gap-2"
                      >
                        {copied ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy Caption</>}
                      </button>
                    </div>
                    
                    <p className="text-white/90 text-xl leading-relaxed mb-8 font-serif italic border-l-2 border-[#10b981]/30 pl-6">
                      {verseData.fb_caption}
                    </p>
                    
                    <div className="flex flex-wrap gap-2 mb-10">
                      {verseData.hashtags.map((tag, i) => (
                        <span key={i} className="text-[11px] px-4 py-1.5 bg-[#10b981]/10 text-[#34d399] rounded-full font-bold border border-[#10b981]/20">
                          {tag.startsWith('#') ? tag : `#${tag}`}
                        </span>
                      ))}
                    </div>
                    
                    <div className="grid grid-cols-2 gap-4">
                      <button
                        onClick={shareToFacebook}
                        className="py-4 bg-[#1877F2] hover:bg-[#166fe5] text-white rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-3 shadow-xl shadow-[#1877F2]/20 active:scale-[0.98]"
                      >
                        <Facebook size={20} /> Facebook
                      </button>
                      <button
                        onClick={shareToInstagram}
                        className="py-4 bg-gradient-to-br from-[#833ab4] via-[#fd1d1d] to-[#fcb045] text-white rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-3 shadow-xl shadow-red-500/20 active:scale-[0.98]"
                      >
                        <Instagram size={20} /> Instagram
                      </button>
                    </div>

                    <AnimatePresence>
                      {instagramMode && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="mt-4 p-4 bg-white/5 border border-white/10 rounded-xl text-center"
                        >
                          <p className="text-xs text-[#34d399] font-bold">
                            ✨ ক্যাপশন কপি করা হয়েছে এবং ইমেজ ডাউনলোড শুরু হয়েছে! এখন ইনস্টাগ্রামে গিয়ে পোস্ট করুন।
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                <div className="bg-gradient-to-br from-[#059669] to-[#115e59] rounded-[32px] p-10 text-white flex flex-col justify-between relative overflow-hidden shadow-2xl shadow-emerald-900/40">
                  <div className="absolute top-0 right-0 p-10 opacity-10 rotate-12">
                    <Sparkles size={160} />
                  </div>
                  
                  <div className="relative z-10">
                    <div className="w-14 h-14 bg-white/10 backdrop-blur-md rounded-2xl flex items-center justify-center mb-6 border border-white/20">
                      <Sparkles className="text-[#a7f3d0]" size={28} />
                    </div>
                    <h4 className="text-2xl font-serif italic mb-4">নূর-ই-হেদায়েত</h4>
                    <p className="text-sm opacity-80 leading-relaxed font-medium">
                      আপনার প্রতিটি পোস্ট হোক ইসলামের দাওয়াত। সুন্দর ডিজাইন এবং সঠিক রেফারেন্স সহ শেয়ার করুন সবার মাঝে।
                    </p>
                  </div>

                  <div className="relative z-10 pt-10 space-y-3">
                    <div className="p-4 bg-black/20 rounded-2xl border border-white/5">
                      <p className="text-[10px] uppercase tracking-widest opacity-50 mb-1">Partner</p>
                      <p className="text-sm font-bold text-[#6ee7b7]">Business Growth Expert</p>
                    </div>
                    <button 
                      onClick={handleShare}
                      className="w-full py-4 bg-white text-emerald-900 rounded-2xl text-sm font-bold transition-all flex items-center justify-center gap-2 shadow-xl active:scale-95"
                    >
                      <Share2 size={18} /> বন্ধুদের পাঠান
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Footer */}
      <footer className="max-w-6xl mx-auto px-6 py-20 border-t border-white/5 mt-20 text-center relative z-10">
        <div className="flex flex-col items-center gap-8">
          <div className="w-14 h-14 bg-[#10b981]/10 rounded-2xl flex items-center justify-center text-[#10b981] border border-[#10b981]/20">
            <BookOpen size={28} />
          </div>
          <div className="space-y-3">
            <p className="text-sm uppercase tracking-[0.5em] text-[#34d399] font-black">
              Nur-e-Hidayat
            </p>
            <p className="text-xs opacity-40 font-bold max-w-md mx-auto leading-relaxed">
              Divine guidance for your daily life, powered by advanced artificial intelligence. Developed for spiritual growth and community sharing.
            </p>
          </div>
          <div className="flex items-center gap-6 pt-6 opacity-30">
            <Facebook size={20} className="hover:opacity-100 transition-opacity cursor-pointer" />
            <Instagram size={20} className="hover:opacity-100 transition-opacity cursor-pointer" />
            <Twitter size={20} className="hover:opacity-100 transition-opacity cursor-pointer" />
          </div>
          <div className="pt-8 flex flex-col items-center gap-2">
            <p className="text-[10px] opacity-20 font-black uppercase tracking-[0.3em]">
              Official Branding Partner
            </p>
            <p className="text-lg font-serif italic text-[#10b981]/50">
              Business Growth Expert
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}


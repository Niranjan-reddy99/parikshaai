import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, Newspaper, UploadCloud, X } from 'lucide-react';
import { API_BASE, adminHeaders } from '../../lib/adminApi';
import { C } from '../../lib/tokens';
import { Spinner } from '../ui/Spinner';

interface UploadCurrentAffairsModalProps {
  onClose: () => void;
  onComplete?: () => void;
}

export function UploadCurrentAffairsModal({ onClose, onComplete }: UploadCurrentAffairsModalProps) {
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState('PIB / Official Gazette');
  const [publishedDate, setPublishedDate] = useState(new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState<'idle' | 'uploading' | 'done' | 'error'>('idle');
  const [statusMsg, setStatusMsg] = useState('');
  const [ingestedCount, setIngestedCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a PDF or text file.');
      return;
    }

    setStatus('uploading');
    setStatusMsg('Uploading document and extracting syllabus items via Gemini...');
    setError(null);

    try {
      const form = new FormData();
      form.append('file', file);
      form.append('source', source.trim() || 'Uploaded Document');
      if (publishedDate) form.append('published_date', publishedDate);

      const res = await fetch(`${API_BASE}/admin/current-affairs/upload-pdf`, {
        method: 'POST',
        headers: adminHeaders(),
        body: form,
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || data.message || `Upload failed (${res.status})`);
      }

      setIngestedCount(data.items_ingested || data.items_extracted || 0);
      setStatus('done');
      setStatusMsg(`Successfully extracted and ingested ${data.items_ingested || 0} current affairs items!`);
      if (onComplete) onComplete();
    } catch (err: any) {
      setStatus('error');
      setError(err?.message || 'Current affairs document upload failed.');
    }
  };

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.75)',
      backdropFilter: 'blur(8px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 9999,
      padding: 16,
    }}>
      <div style={{
        background: '#111827',
        border: `1px solid ${C.border}`,
        borderRadius: 20,
        width: '100%',
        maxWidth: 520,
        overflow: 'hidden',
        boxShadow: '0 25px 50px -12px rgba(0,0,0,0.5)',
      }}>
        <div style={{
          padding: '18px 24px',
          borderBottom: `1px solid ${C.border}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{
              width: 34, height: 34, borderRadius: 10,
              background: 'rgba(59,130,246,0.15)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Newspaper size={18} color="#3b82f6" />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: C.text }}>
                Upload Current Affairs Document
              </h3>
              <p style={{ margin: '2px 0 0', fontSize: 12, color: C.textSec }}>
                Extract and syllabus-tag news items from PDF or document
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              color: C.textSec, padding: 4, borderRadius: 6,
            }}
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleUpload} style={{ padding: 24 }}>
          {status === 'done' ? (
            <div style={{ textAlign: 'center', padding: '24px 12px' }}>
              <CheckCircle2 size={44} color={C.success} style={{ margin: '0 auto 14px' }} />
              <div style={{ fontSize: 16, fontWeight: 800, color: C.text, marginBottom: 6 }}>
                Ingestion Completed!
              </div>
              <p style={{ fontSize: 13, color: C.textSec, marginBottom: 20 }}>
                {statusMsg}
              </p>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '10px 24px',
                  borderRadius: 10,
                  background: C.accent,
                  color: '#fff',
                  border: 'none',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                Done
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div>
                <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 6 }}>
                  Current Affairs PDF or Text File
                </label>
                <div
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    border: `2px dashed ${file ? C.accent : 'rgba(255,255,255,0.15)'}`,
                    borderRadius: 12,
                    padding: '24px 16px',
                    textAlign: 'center',
                    cursor: 'pointer',
                    background: file ? 'rgba(59,130,246,0.04)' : 'rgba(255,255,255,0.02)',
                    transition: 'all 0.2s ease',
                  }}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.txt"
                    style={{ display: 'none' }}
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                  {file ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <FileText size={20} color={C.accent} />
                      <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{file.name}</span>
                      <span style={{ fontSize: 11, color: C.textSec }}>({(file.size / 1024).toFixed(1)} KB)</span>
                    </div>
                  ) : (
                    <div>
                      <UploadCloud size={28} color={C.textSec} style={{ margin: '0 auto 8px' }} />
                      <div style={{ fontSize: 13, fontWeight: 600, color: C.text }}>
                        Click to select PDF or drag & drop
                      </div>
                      <div style={{ fontSize: 11, color: C.textSec, marginTop: 4 }}>
                        Supports PIB bulletins, monthly digests, and policy summaries
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 6 }}>
                    Source Name
                  </label>
                  <input
                    type="text"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    placeholder="e.g. PIB, The Hindu, State Gazette"
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      background: 'rgba(255,255,255,0.05)',
                      border: `1px solid ${C.border}`,
                      borderRadius: 8,
                      color: C.text,
                      fontSize: 13,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 700, color: C.text, marginBottom: 6 }}>
                    Published Date
                  </label>
                  <input
                    type="date"
                    value={publishedDate}
                    onChange={(e) => setPublishedDate(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 12px',
                      background: 'rgba(255,255,255,0.05)',
                      border: `1px solid ${C.border}`,
                      borderRadius: 8,
                      color: C.text,
                      fontSize: 13,
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              {error && (
                <div style={{
                  padding: '10px 14px',
                  background: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  color: C.danger,
                  fontSize: 12,
                }}>
                  <AlertCircle size={15} style={{ flexShrink: 0 }} />
                  <span>{error}</span>
                </div>
              )}

              {status === 'uploading' && (
                <div style={{
                  padding: '10px 14px',
                  background: 'rgba(59,130,246,0.1)',
                  border: '1px solid rgba(59,130,246,0.3)',
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  color: '#60a5fa',
                  fontSize: 12,
                }}>
                  <Spinner size={14} />
                  <span>{statusMsg}</span>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
                <button
                  type="button"
                  onClick={onClose}
                  disabled={status === 'uploading'}
                  style={{
                    padding: '9px 16px',
                    borderRadius: 8,
                    background: 'none',
                    border: `1px solid ${C.border}`,
                    color: C.textSec,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!file || status === 'uploading'}
                  style={{
                    padding: '9px 20px',
                    borderRadius: 8,
                    background: !file || status === 'uploading' ? 'rgba(59,130,246,0.3)' : '#2563eb',
                    border: 'none',
                    color: '#fff',
                    fontSize: 13,
                    fontWeight: 700,
                    cursor: !file || status === 'uploading' ? 'not-allowed' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {status === 'uploading' ? <Spinner size={13} /> : <UploadCloud size={14} />}
                  Extract & Ingest
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}

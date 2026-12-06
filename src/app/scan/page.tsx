'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import UtilityFrame from '@/platform/UtilityFrame';
import NextImage from 'next/image';
import { Camera, CircleCheck, ScanLine } from 'lucide-react';
import { scanPixels } from '@/platform/qr';
import './scan.css';

export default function ScanPage() {
  const [status,setStatus] = useState('Choose a demo code to identify its recipient.');
  const [found,setFound] = useState(false);
  const [camera,setCamera] = useState(false);
  const token = useRef(0);
  const stream = useRef<MediaStream | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  function stop() {
    token.current++;
    clearTimeout(timer.current); stream.current?.getTracks().forEach(track => track.stop()); stream.current=null;
    if (video.current) video.current.srcObject=null;
  }
  useEffect(() => () => stop(),[]);
  function start() {stop(); setCamera(false);setFound(false);return token.current;}
  function success() {stop();setCamera(false);setFound(true);setStatus('Verified demo recipient: Lake Café.');}
  async function imageScan(src:string, release=false) {
    const invocation=start();setStatus('Reading image…');
    try {
      const image=new Image();image.src=src;await image.decode();
      const recipient=await scanPixels(image,image.naturalWidth,image.naturalHeight);
      if(invocation!==token.current)return;
      if(recipient)success(); else setStatus('No QR code found. Try a sharper image or the demo sample.');
    } catch(e) {if(invocation===token.current)setStatus(e instanceof Error && e.message.includes('Foldlane') ? e.message : 'Unable to read this image. Try a PNG or JPEG.');}
    finally {if(release)URL.revokeObjectURL(src);}
  }
  async function openCamera() {
    const invocation=start();
    if(!navigator.mediaDevices?.getUserMedia){setStatus('Camera scanning is unavailable here. Upload an image or use the sample.');return;}
    setCamera(true); setStatus('Waiting for camera permission…');
    try {
      const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      if(invocation!==token.current){media.getTracks().forEach(track=>track.stop());return;}
      stream.current=media;
      if(!video.current)throw new Error();
      video.current.srcObject=media;await video.current.play();
      if(invocation!==token.current)return;
      setStatus('Hold a Foldlane demo code inside the frame.');
      const scan=async () => {
        if(invocation!==token.current || !video.current)return;
        try {
          const v=video.current;
          const payee=v.readyState>=2 ? await scanPixels(v,v.videoWidth,v.videoHeight) : null;
          if(invocation!==token.current)return;
          if(payee){success();return;}
          timer.current=setTimeout(()=>void scan(),240);
        }catch {if(invocation===token.current){stop();setCamera(false);setStatus('Unsupported code. Use a Foldlane demo code.');}}
      };
      void scan();
    } catch(e) {
      if(invocation!==token.current)return;
      stop();setCamera(false);
      setStatus(e instanceof DOMException && e.name==='NotAllowedError'?'Camera permission denied. Upload an image or use the sample.':'Camera unavailable. Upload an image or use the sample.');
    }
  }
  return <UtilityFrame><div className="fl-scan">
    <div className="fl-utility-heading">
      <h1>Scan a demo QR</h1>
      <p>Find a demo recipient. Scanned images stay on this device.</p>
    </div>
    <div className="fl-scan-workspace">
      <div className="fl-scan-preview">
        <section className="qr-sample" aria-labelledby="qr-merchant">
          <div className="qr-sample-image">
            <NextImage unoptimized width={144} height={144} alt="Lake Café demonstration QR" src="/brand/lake-cafe-qr.png"/>
          </div>
          <div><p>Demo merchant</p><h2 id="qr-merchant">Lake Café</h2><button onClick={()=>void imageScan('/brand/lake-cafe-qr.png')}>Read sample</button></div>
        </section>
        <div className="fl-scan-result" data-found={found}>
          {found ? <CircleCheck size={20} aria-hidden="true"/> : <ScanLine size={20} aria-hidden="true"/>}
          <p role="status">{status}</p>
          {found && <Link className="fl-utility-action" prefetch={false} href="/?pay=lake-cafe">Review demo payment <span aria-hidden="true">→</span></Link>}
        </div>
      </div>
      <section className="fl-scan-actions" aria-labelledby="qr-options">
        <h2 id="qr-options">Scan another code</h2>
        <button onClick={()=>camera?(start(),setStatus('Camera stopped.')):void openCamera()}><Camera size={17} aria-hidden="true"/>{camera?'Stop camera':'Use camera'}</button>
        <video ref={video} hidden={!camera} muted playsInline aria-label="Live demo QR scan"/>
        <div className="fl-scan-upload">
          <label htmlFor="qr-upload">Upload a QR image</label>
          <p id="qr-upload-hint">PNG, JPEG or WebP, under 5 MB.</p>
          <input id="qr-upload" type="file" aria-describedby="qr-upload-hint" accept="image/png,image/jpeg,image/webp" onChange={event=>{const f=event.target.files?.[0];event.target.value='';if(!f)return;if(f.size>5*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(f.type)){start();setStatus('Choose a PNG, JPEG or WebP under 5 MB.');return;}void imageScan(URL.createObjectURL(f),true);}}/>
        </div>
      </section>
    </div>
  </div></UtilityFrame>;
}

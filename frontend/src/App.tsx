import React, { useState, useEffect, useRef } from 'react';
import { 
  Shield, 
  Activity, 
  Settings as SettingsIcon, 
  FileText, 
  AlertTriangle, 
  Search, 
  CheckCircle, 
  XCircle, 
  User, 
  LogOut, 
  Sun, 
  Moon, 
  Radio, 
  Plus, 
  RefreshCw, 
  Camera as CameraIcon, 
  Sliders, 
  Download, 
  Printer, 
  Clock, 
  Map as MapIcon,
  Database,
  Menu,
  Smartphone
} from 'lucide-react';

// Recharts imports for analytics
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';

// Leaflet import (fallback to global window L if npm resolving is picky)
declare const L: any;

// App state interfaces
interface UserProfile {
  username: string;
  role: string;
  full_name: string;
  access_token: string;
}

interface Location {
  id: number;
  name: string;
  road_name: string;
  latitude: number;
  longitude: number;
  speed_limit: number;
}

interface Camera {
  id: string;
  serial_number: string;
  model: string;
  ip_address: string;
  port: number;
  status: string;
  recording_status: string;
  firmware_version: string;
  storage_total_gb: number;
  storage_used_gb: number;
  location?: Location;
}

interface Vehicle {
  id: number;
  type: string;
  color: string;
  confidence: number;
  license_plates?: LicensePlate[];
  speed_events?: SpeedEvent[];
}

interface LicensePlate {
  plate_text: string;
  plate_country: string;
  plate_state: string;
  ocr_confidence: number;
  crop_image_url: string;
}

interface SpeedEvent {
  id: number;
  speed_measured: number;
  radar_confidence: number;
  timestamp: string;
  lane_number: number;
  camera_id: string;
  vehicle?: Vehicle;
  camera?: Camera;
}

interface Violation {
  id: number;
  timestamp: string;
  overspeed_amount: number;
  base_fine: number;
  status: string;
  officer_comments?: string;
  tamper_proof_id: string;
  review_timestamp?: string;
  speed_event: SpeedEvent;
  evidence: Array<{ id: number; type: string; file_path: string; mime_type: string }>;
  reviewer?: { username: string; full_name: string };
}

interface SystemSettings {
  id: number;
  key: string;
  value: string;
  description: string;
}

interface AuditLog {
  id: number;
  action: string;
  target_type: string;
  target_id: string;
  timestamp: string;
  ip_address: string;
  details: string;
  user?: { username: string; full_name: string };
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'violations' | 'analytics' | 'cameras' | 'logs' | 'settings'>('dashboard');
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [token, setToken] = useState<string | null>(null);

  // Mobile camera & Sidebar states
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [localWarningFlash, setLocalWarningFlash] = useState(false);
  const [simulatedSpeed, setSimulatedSpeed] = useState(78);
  const [simulatedVehicleType, setSimulatedVehicleType] = useState('Car');
  const [simulatedPlate, setSimulatedPlate] = useState('CA-9A1F88');
  const [autoDetectDemo, setAutoDetectDemo] = useState(false);

  // Authentication credentials state
  const [username, setUsername] = useState('officer');
  const [password, setPassword] = useState('officer123');
  const [authError, setAuthError] = useState('');

  // Live WebSocket state
  const [wsConnected, setWsConnected] = useState(false);
  const [activeAlert, setActiveAlert] = useState<any | null>(null);
  const [recentReadings, setRecentReadings] = useState<any[]>([]);

  // Database models list states
  const [violations, setViolations] = useState<Violation[]>([]);
  const [cameras, setCameras] = useState<Camera[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [settings, setSettings] = useState<SystemSettings[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);

  // Filter states for Violations Search
  const [filterPlate, setFilterPlate] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');
  const [filterCamera, setFilterCamera] = useState('');

  // Selected camera stream key
  const [selectedCameraId, setSelectedCameraId] = useState<string>('CAM-001');

  // Trigger modal viewer
  const [selectedViolation, setSelectedViolation] = useState<Violation | null>(null);
  const [reviewComments, setReviewComments] = useState('');

  // Camera creation dialog states
  const [showAddCam, setShowAddCam] = useState(false);
  const [newCamId, setNewCamId] = useState('');
  const [newCamSerial, setNewCamSerial] = useState('');
  const [newCamModel, setNewCamModel] = useState('Edge-Vision-Radar-X');
  const [newCamIP, setNewCamIP] = useState('192.168.10.35');
  const [newCamPort, setNewCamPort] = useState(554);
  const [newCamLocId, setNewCamLocId] = useState<number>(1);

  // Location creation states
  const [showAddLoc, setShowAddLoc] = useState(false);
  const [newLocName, setNewLocName] = useState('');
  const [newLocRoad, setNewLocRoad] = useState('');
  const [newLocLat, setNewLocLat] = useState(40.75);
  const [newLocLon, setNewLocLon] = useState(-73.98);
  const [newLocLimit, setNewLocLimit] = useState(60);

  // WebSocket handle
  const wsRef = useRef<WebSocket | null>(null);

  // Theme effects
  useEffect(() => {
    const root = window.document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  // Phone stream uploading states and refs
  const [isUploadingStream, setIsUploadingStream] = useState(false);
  const [uploadStreamError, setUploadStreamError] = useState('');
  const uploadWsRef = useRef<WebSocket | null>(null);
  const uploadIntervalRef = useRef<any>(null);
  const uploadStreamMediaRef = useRef<MediaStream | null>(null);
  const hiddenVideoRef = useRef<HTMLVideoElement | null>(null);

  const stopUploadingStream = () => {
    setIsUploadingStream(false);
    if (uploadIntervalRef.current) {
      clearInterval(uploadIntervalRef.current);
      uploadIntervalRef.current = null;
    }
    if (uploadWsRef.current) {
      uploadWsRef.current.close();
      uploadWsRef.current = null;
    }
    if (uploadStreamMediaRef.current) {
      uploadStreamMediaRef.current.getTracks().forEach(t => t.stop());
      uploadStreamMediaRef.current = null;
    }
  };

  const startUploadingStream = async () => {
    try {
      setUploadStreamError('');
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'environment',
          width: { ideal: 640 },
          height: { ideal: 480 }
        },
        audio: false
      });
      
      uploadStreamMediaRef.current = stream;
      if (hiddenVideoRef.current) {
        hiddenVideoRef.current.srcObject = stream;
        await hiddenVideoRef.current.play();
      }
      
      const wsUrl = `ws://${window.location.host}/api/ws/upload_stream/${selectedCameraId}`;
      const ws = new WebSocket(wsUrl);
      uploadWsRef.current = ws;
      
      ws.onopen = () => {
        console.log("Upload stream WebSocket opened.");
        setIsUploadingStream(true);
        
        const canvas = document.createElement('canvas');
        canvas.width = 640;
        canvas.height = 480;
        const ctx = canvas.getContext('2d');
        
        uploadIntervalRef.current = setInterval(() => {
          if (hiddenVideoRef.current && ws.readyState === WebSocket.OPEN && ctx) {
            ctx.drawImage(hiddenVideoRef.current, 0, 0, 640, 480);
            canvas.toBlob((blob) => {
              if (blob) {
                blob.arrayBuffer().then((buf) => {
                  ws.send(buf);
                });
              }
            }, 'image/jpeg', 0.6);
          }
        }, 80); // ~12 FPS
      };
      
      ws.onerror = (err) => {
        console.error("Upload stream WebSocket error:", err);
        setUploadStreamError('Connection to radar server failed.');
        stopUploadingStream();
      };
      
      ws.onclose = () => {
        console.log("Upload stream WebSocket closed.");
        stopUploadingStream();
      };
      
    } catch (err) {
      console.error("Error accessing mobile camera:", err);
      setUploadStreamError('Camera permission denied or not available.');
    }
  };

  // 1. Trigger Local Capture (upload to backend /violations/manual)
  const triggerLocalCapture = async (
    customSpeed?: number,
    customType?: string,
    customPlate?: string
  ) => {
    const video = videoRef.current;
    if (!video || selectedCameraId !== 'local-phone') return;

    try {
      const speed = customSpeed || simulatedSpeed;
      const type = customType || simulatedVehicleType;
      const plate = customPlate || simulatedPlate;

      // Create canvas to grab the full video frame
      const canvasFull = document.createElement('canvas');
      canvasFull.width = video.videoWidth || 640;
      canvasFull.height = video.videoHeight || 480;
      const ctxFull = canvasFull.getContext('2d');
      if (!ctxFull) return;

      // Draw current video frame
      ctxFull.drawImage(video, 0, 0, canvasFull.width, canvasFull.height);
      const fullB64 = canvasFull.toDataURL('image/jpeg', 0.85);

      // Generate a highly realistic mock License Plate Recognition crop
      const canvasPlate = document.createElement('canvas');
      canvasPlate.width = 180;
      canvasPlate.height = 60;
      const ctxPlate = canvasPlate.getContext('2d');
      if (ctxPlate) {
        // Draw license plate background
        ctxPlate.fillStyle = '#f8fafc'; // light slate
        ctxPlate.fillRect(0, 0, 180, 60);

        // Border
        ctxPlate.strokeStyle = '#1e293b'; // dark slate
        ctxPlate.lineWidth = 4;
        ctxPlate.strokeRect(4, 4, 172, 52);

        // State label (California style)
        ctxPlate.fillStyle = '#b91c1c'; // red-700
        ctxPlate.font = 'bold 9px sans-serif';
        ctxPlate.textAlign = 'center';
        ctxPlate.fillText('CALIFORNIA', 90, 16);

        // Plate Text
        ctxPlate.fillStyle = '#0f172a'; // dark text
        ctxPlate.font = 'bold 24px Courier New';
        ctxPlate.textAlign = 'center';
        ctxPlate.fillText(plate, 90, 42);

        // Add some mock noise
        ctxPlate.strokeStyle = 'rgba(0,0,0,0.1)';
        ctxPlate.lineWidth = 1;
        ctxPlate.beginPath();
        ctxPlate.moveTo(0, 25);
        ctxPlate.lineTo(180, 40);
        ctxPlate.stroke();
      }
      const plateB64 = canvasPlate.toDataURL('image/jpeg', 0.9);

      // Trigger warning flash UI feedback
      setLocalWarningFlash(true);
      setTimeout(() => setLocalWarningFlash(false), 2000);

      // POST to FastAPI backend manual ingest endpoint
      const response = await fetch('/api/violations/manual', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          camera_id: 'CAM-001',
          speed_measured: speed,
          vehicle_type: type,
          plate_text: plate,
          full_photo_base64: fullB64,
          plate_photo_base64: plateB64,
          lane_number: Math.floor(Math.random() * 3) + 1
        })
      });

      if (response.ok) {
        console.log("Local camera violation ingest success!");
        fetchData(); // Reload list and statistics
      } else {
        const errorData = await response.json();
        console.error("Local camera violation ingest failure:", errorData);
      }
    } catch (err) {
      console.error("Error triggering local capture:", err);
    }
  };

  // 2. Access local user media camera stream
  useEffect(() => {
    let active = true;
    stopUploadingStream();
    if (selectedCameraId === 'local-phone') {
      const startCamera = async () => {
        try {
          // Clean up old streams first
          if (localStream) {
            localStream.getTracks().forEach(track => track.stop());
          }
          const stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: facingMode,
              width: { ideal: 1280 },
              height: { ideal: 720 }
            },
            audio: false
          });
          if (active) {
            setLocalStream(stream);
            if (videoRef.current) {
              videoRef.current.srcObject = stream;
            }
          }
        } catch (err) {
          console.error("Error accessing camera: ", err);
          alert("Could not access camera. Please check permissions.");
        }
      };
      startCamera();
    } else {
      if (localStream) {
        localStream.getTracks().forEach(track => track.stop());
        setLocalStream(null);
      }
    }

    return () => {
      active = false;
    };
  }, [selectedCameraId, facingMode]);

  // 3. Draw Speed Gates and simulate tracking on canvas overlay
  useEffect(() => {
    let animationFrameId: number;
    let vehicleY = 0;
    let vehicleX = 150;
    let trackSpeed = 0;
    let trackPlate = "";
    let trackState: 'idle' | 'tracking' | 'alert' = 'idle';
    let alertTimer = 0;

    const drawOverlay = () => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (!canvas || !video || selectedCameraId !== 'local-phone') return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const width = video.clientWidth;
      const height = video.clientHeight;
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.clearRect(0, 0, width, height);

      const gateAY = Math.round(height * 0.4);
      const gateBY = Math.round(height * 0.7);

      // Gate A (Yellow - Entry)
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(20, gateAY);
      ctx.lineTo(width - 20, gateAY);
      ctx.stroke();

      ctx.fillStyle = '#eab308';
      ctx.font = 'bold 10px Courier New';
      ctx.fillText('ENTRY SPEED GATE A', 25, gateAY - 6);

      // Gate B (Red - Exit)
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(20, gateBY);
      ctx.lineTo(width - 20, gateBY);
      ctx.stroke();

      ctx.fillStyle = '#ef4444';
      ctx.fillText('EXIT SPEED GATE B (LIMIT 60 km/h)', 25, gateBY - 6);

      // Animate tracking box
      if (trackState === 'idle') {
        if (Math.random() < 0.01) {
          trackState = 'tracking';
          vehicleY = gateAY - 40;
          vehicleX = 40 + Math.random() * (width - 150);
          trackSpeed = 45 + Math.random() * 50;
          trackPlate = ['CA-', 'NY-', 'TX-', 'FL-'][Math.floor(Math.random() * 4)] + Math.floor(100000 + Math.random() * 900000);
        }
      } else if (trackState === 'tracking') {
        vehicleY += 4;
        
        ctx.strokeStyle = '#10b981';
        ctx.lineWidth = 2;
        ctx.strokeRect(vehicleX, vehicleY, 80, 50);

        ctx.fillStyle = '#10b981';
        ctx.font = 'bold 9px Arial';
        ctx.fillText(`VEHICLE TYPE: Car`, vehicleX, vehicleY - 14);
        ctx.fillText(`PLATE OCR: ${trackPlate}`, vehicleX, vehicleY - 4);

        if (vehicleY + 25 >= gateAY && vehicleY + 25 <= gateBY) {
          ctx.fillStyle = '#eab308';
          ctx.fillText(`MEASURING SPEED...`, vehicleX, vehicleY + 62);
        }

        if (vehicleY + 25 >= gateBY) {
          if (trackSpeed > 60) {
            trackState = 'alert';
            alertTimer = 0;
            if (autoDetectDemo) {
              triggerLocalCapture(trackSpeed, 'Car', trackPlate);
            }
          } else {
            trackState = 'idle';
          }
        }
      } else if (trackState === 'alert') {
        alertTimer++;
        ctx.strokeStyle = alertTimer % 10 < 5 ? '#ef4444' : '#ffffff';
        ctx.lineWidth = 3;
        ctx.strokeRect(vehicleX, vehicleY, 80, 50);

        ctx.fillStyle = '#ef4444';
        ctx.font = 'bold 12px Arial';
        ctx.fillText(`OVERSPEED: ${Math.round(trackSpeed)} km/h`, vehicleX, vehicleY - 8);

        if (alertTimer > 30) {
          trackState = 'idle';
        }
      }

      // Calibration crosshair
      ctx.strokeStyle = 'rgba(255,255,255,0.15)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(width / 2, height / 2, 40, 0, 2 * Math.PI);
      ctx.moveTo(width / 2 - 60, height / 2);
      ctx.lineTo(width / 2 + 60, height / 2);
      ctx.moveTo(width / 2, height / 2 - 60);
      ctx.lineTo(width / 2, height / 2 + 60);
      ctx.stroke();

      animationFrameId = requestAnimationFrame(drawOverlay);
    };

    if (selectedCameraId === 'local-phone') {
      animationFrameId = requestAnimationFrame(drawOverlay);
    }

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [selectedCameraId, autoDetectDemo, simulatedSpeed, simulatedVehicleType, simulatedPlate, token]);

  // Load configuration and static listings on load or token change
  useEffect(() => {
    if (token) {
      fetchData();
      connectWebSocket();
    }
    return () => {
      if (wsRef.current) wsRef.current.close();
    };
  }, [token]);

  const fetchData = async () => {
    try {
      const headers = { 'Authorization': `Bearer ${token}` };
      
      const [resCams, resLocs, resViols, resAnalytics, resLogs, resSettings] = await Promise.all([
        fetch('/api/cameras', { headers }).then(r => r.json()),
        fetch('/api/locations', { headers }).then(r => r.json()),
        fetch('/api/violations', { headers }).then(r => r.json()),
        fetch('/api/analytics/summary', { headers }).then(r => r.json()),
        fetch('/api/audit-logs', { headers }).then(r => r.json()).catch(() => []),
        fetch('/api/settings', { headers }).then(r => r.json())
      ]);

      setCameras(resCams || []);
      setLocations(resLocs || []);
      setViolations(resViols || []);
      setAnalytics(resAnalytics || null);
      setAuditLogs(resLogs || []);
      setSettings(resSettings || []);
      
      if (resCams && resCams.length > 0 && !selectedCameraId) {
        setSelectedCameraId(resCams[0].id);
      }
    } catch (err) {
      console.error("Error loading application lists", err);
    }
  };

  const connectWebSocket = () => {
    const wsUrl = `ws://${window.location.host}/api/ws`;
    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
    };

    ws.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      if (payload.event === 'violation_detected') {
        const violData = payload.data;
        // Trigger live siren alert
        setActiveAlert(violData);
        
        // Add to active scroll log
        setRecentReadings(prev => [violData, ...prev.slice(0, 15)]);

        // Refresh violations list and analytics
        fetchData();

        // Clear active banner automatically after 8 seconds
        setTimeout(() => {
          setActiveAlert((curr: any) => curr && curr.id === violData.id ? null : curr);
        }, 8000);
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
      // Attempt reconnection after 3 seconds
      setTimeout(() => {
        if (token) connectWebSocket();
      }, 3000);
    };
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, email: `${username}@policedept.gov`, password, full_name: '', role_id: 1 })
      });
      if (!response.ok) {
        throw new Error("Invalid username or password credentials");
      }
      const data = await response.json();
      setToken(data.access_token);
      setCurrentUser({
        username,
        role: data.role,
        full_name: data.full_name,
        access_token: data.access_token
      });
    } catch (err: any) {
      setAuthError(err.message);
    }
  };

  const handleLogout = () => {
    setToken(null);
    setCurrentUser(null);
    if (wsRef.current) wsRef.current.close();
  };

  const handleReviewViolation = async (status: 'Approved' | 'Rejected') => {
    if (!selectedViolation) return;
    try {
      const response = await fetch(`/api/violations/${selectedViolation.id}/review`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ status, officer_comments: reviewComments })
      });
      if (response.ok) {
        setSelectedViolation(null);
        setReviewComments('');
        fetchData(); // Reload list
      } else {
        const data = await response.json();
        alert(data.detail || "Failed to update review status");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddCamera = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const response = await fetch('/api/cameras', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          id: newCamId,
          serial_number: newCamSerial,
          model: newCamModel,
          ip_address: newCamIP,
          port: newCamPort,
          location_id: newCamLocId
        })
      });
      if (response.ok) {
        setShowAddCam(false);
        setNewCamId('');
        setNewCamSerial('');
        fetchData();
      } else {
        const err = await response.json();
        alert(err.detail || "Error registering camera");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const response = await fetch('/api/locations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          name: newLocName,
          road_name: newLocRoad,
          latitude: newLocLat,
          longitude: newLocLon,
          speed_limit: newLocLimit
        })
      });
      if (response.ok) {
        setShowAddLoc(false);
        setNewLocName('');
        setNewLocRoad('');
        fetchData();
      } else {
        const err = await response.json();
        alert(err.detail || "Error adding location");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleUpdateSetting = async (key: string, value: string) => {
    try {
      const response = await fetch(`/api/settings/${key}`, {
        method: 'PUT',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ value })
      });
      if (response.ok) {
        fetchData();
      } else {
        const data = await response.json();
        alert(data.detail || "Failed to update setting");
      }
    } catch (err) {
      console.error(err);
    }
  };

  // Filtered Violations Table logic
  const filteredViolations = violations.filter(v => {
    const matchesPlate = !filterPlate || (v.speed_event.vehicle?.license_plates?.[0]?.plate_text || '').toLowerCase().includes(filterPlate.toLowerCase());
    const matchesStatus = !filterStatus || v.status === filterStatus;
    const matchesType = !filterType || (v.speed_event.vehicle?.type || '') === filterType;
    const matchesCamera = !filterCamera || v.speed_event.camera_id === filterCamera;
    return matchesPlate && matchesStatus && matchesType && matchesCamera;
  });

  if (!currentUser) {
    return (
      <div className={`min-h-screen flex items-center justify-center transition-colors duration-300 ${darkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900'}`}>
        {/* Floating siren backdrop glow */}
        <div className="absolute top-10 right-10 z-50">
          <button 
            onClick={() => setDarkMode(!darkMode)}
            className="p-3 rounded-full border border-slate-700 bg-slate-800 text-slate-300 hover:text-white transition-all shadow-md"
          >
            {darkMode ? <Sun size={20} /> : <Moon size={20} />}
          </button>
        </div>

        <div className="absolute inset-0 overflow-hidden pointer-events-none opacity-20 dark:opacity-30">
          <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-blue-600 rounded-full blur-3xl"></div>
          <div className="absolute bottom-1/4 right-1/4 w-96 h-96 bg-red-600 rounded-full blur-3xl"></div>
        </div>

        <div className="w-full max-w-md p-8 rounded-2xl glass-panel relative z-10 shadow-2xl border border-slate-800">
          <div className="flex flex-col items-center mb-8">
            <div className="w-16 h-16 rounded-2xl bg-police-600 flex items-center justify-center shadow-lg shadow-police-900/50 mb-4 animate-pulse">
              <Shield size={36} className="text-white" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white">SPEED CONTROL AI</h1>
            <p className="text-slate-400 text-xs mt-1">Traffic Enforcement Evidence & Radar Vault</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">Officer Username</label>
              <input 
                type="text" 
                value={username}
                onChange={e => setUsername(e.target.value)}
                placeholder="officer / supervisor / admin"
                className="w-full px-4 py-3 rounded-lg border border-slate-800 bg-slate-900 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-police-500 transition-all"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2">Password</label>
              <input 
                type="password" 
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full px-4 py-3 rounded-lg border border-slate-800 bg-slate-900 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-police-500 transition-all"
                required
              />
            </div>

            {authError && (
              <div className="p-3 bg-red-950 border border-red-800 rounded-lg flex items-center gap-2 text-red-300 text-xs">
                <AlertTriangle size={16} />
                <span>{authError}</span>
              </div>
            )}

            <button 
              type="submit"
              className="w-full py-3 bg-police-600 hover:bg-police-500 text-white font-semibold rounded-lg shadow-lg hover:shadow-police-950 transition-all"
            >
              Sign In to Terminal
            </button>
          </form>

          <div className="mt-8 pt-6 border-t border-slate-900 text-center text-[10px] text-slate-500 space-y-1">
            <p>Authorized police personnel access only.</p>
            <p>All transaction events are audit logged with tamper checks.</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen flex flex-col font-sans transition-colors duration-200 ${darkMode ? 'bg-slate-950 text-slate-100' : 'bg-slate-900 text-slate-100'}`}>
      
      {/* Top Police Control Header Bar */}
      <header className="h-16 flex items-center justify-between px-6 border-b border-slate-800 bg-slate-950 shadow-md relative z-30">
        <div className="flex items-center gap-3">
          <button 
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="p-2 -ml-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-900 md:hidden animate-fade-in"
            title="Open navigation menu"
          >
            <Menu size={20} />
          </button>
          <div className="p-2 rounded-lg bg-police-600 shadow-md">
            <Shield size={20} className="text-white" />
          </div>
          <div>
            <h1 className="font-extrabold text-base tracking-wider text-white">SPEED RADAR</h1>
            <p className="text-[10px] text-slate-400 font-medium hidden sm:block">DEPARTMENT OF TRAFFIC ENFORCEMENT</p>
          </div>
          <div className="hidden sm:flex items-center gap-2 px-3 py-1 bg-slate-900 rounded-full border border-slate-800 ml-4">
            <span className={`w-2 h-2 rounded-full ${wsConnected ? 'bg-emerald-500 animate-ping' : 'bg-rose-500'}`}></span>
            <span className="text-[10px] font-semibold text-slate-300">{wsConnected ? 'RADAR ONLINE' : 'DISCONNECTED'}</span>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <button 
            onClick={() => setDarkMode(!darkMode)}
            className="p-2 rounded-lg border border-slate-800 hover:bg-slate-900 text-slate-400 hover:text-white transition-all"
          >
            {darkMode ? <Sun size={18} /> : <Moon size={18} />}
          </button>

          <div className="flex items-center gap-3 pl-4 border-l border-slate-800">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-white">{currentUser.full_name}</p>
              <p className="text-[10px] text-police-400 uppercase tracking-widest font-bold">{currentUser.role}</p>
            </div>
            <div className="w-9 h-9 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center">
              <User size={18} className="text-slate-400" />
            </div>
            <button 
              onClick={handleLogout}
              className="p-2 rounded-lg border border-slate-800 hover:bg-rose-950 text-slate-400 hover:text-rose-400 transition-all"
              title="Logout"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Container Layout */}
      <div className="flex flex-1 overflow-hidden relative">
        
        {/* Mobile Navigation Drawer Backdrop */}
        {sidebarOpen && (
          <div 
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 z-30 bg-black/60 md:hidden transition-opacity duration-300"
          />
        )}

        {/* Sidebar Controls */}
        <aside className={`fixed inset-y-0 left-0 z-40 w-64 border-r border-slate-800 bg-slate-950 flex flex-col justify-between py-6 transition-transform duration-300 transform md:relative md:translate-x-0 md:w-64 ${sidebarOpen ? 'translate-x-0' : '-translate-x-full md:flex'}`}>
          <div className="space-y-6">
            <div className="px-4">
              <label className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Navigations</label>
              <div className="mt-3 space-y-1">
                <button 
                  onClick={() => { setActiveTab('dashboard'); setSidebarOpen(false); }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${activeTab === 'dashboard' ? 'bg-police-600 text-white shadow-md' : 'text-slate-400 hover:text-white hover:bg-slate-900'}`}
                >
                  <Activity size={18} />
                  <span>Operations Room</span>
                </button>

                <button 
                  onClick={() => { setActiveTab('violations'); setSidebarOpen(false); }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${activeTab === 'violations' ? 'bg-police-600 text-white shadow-md' : 'text-slate-400 hover:text-white hover:bg-slate-900'}`}
                >
                  <FileText size={18} />
                  <span>Violation Logs</span>
                  {violations.filter(v => v.status === 'Pending').length > 0 && (
                    <span className="ml-auto bg-amber-500 text-slate-950 text-[10px] font-extrabold px-1.5 py-0.5 rounded-full">
                      {violations.filter(v => v.status === 'Pending').length}
                    </span>
                  )}
                </button>

                <button 
                  onClick={() => { setActiveTab('analytics'); setSidebarOpen(false); }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${activeTab === 'analytics' ? 'bg-police-600 text-white shadow-md' : 'text-slate-400 hover:text-white hover:bg-slate-900'}`}
                >
                  <Sliders size={18} />
                  <span>Analytics Room</span>
                </button>

                <button 
                  onClick={() => { setActiveTab('cameras'); setSidebarOpen(false); }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${activeTab === 'cameras' ? 'bg-police-600 text-white shadow-md' : 'text-slate-400 hover:text-white hover:bg-slate-900'}`}
                >
                  <CameraIcon size={18} />
                  <span>Camera Stations</span>
                </button>

                {(currentUser.role === 'Administrator' || currentUser.role === 'Supervisor') && (
                  <button 
                    onClick={() => { setActiveTab('logs'); setSidebarOpen(false); }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${activeTab === 'logs' ? 'bg-police-600 text-white shadow-md' : 'text-slate-400 hover:text-white hover:bg-slate-900'}`}
                  >
                    <Database size={18} />
                    <span>System Audit Logs</span>
                  </button>
                )}

                {currentUser.role === 'Administrator' && (
                  <button 
                    onClick={() => { setActiveTab('settings'); setSidebarOpen(false); }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${activeTab === 'settings' ? 'bg-police-600 text-white shadow-md' : 'text-slate-400 hover:text-white hover:bg-slate-900'}`}
                  >
                    <SettingsIcon size={18} />
                    <span>System Settings</span>
                  </button>
                )}
              </div>
            </div>

            {/* Quick System Telemetry */}
            <div className="px-4 py-3 bg-slate-900/50 border-y border-slate-900 space-y-2">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Database Status</span>
                <span className="font-semibold text-emerald-400">CONNECT</span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Active Camera Nodes</span>
                <span className="font-semibold text-slate-200">{cameras.filter(c => c.status === 'online').length}/{cameras.length}</span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Pending Reviews</span>
                <span className="font-semibold text-amber-400">{violations.filter(v => v.status === 'Pending').length}</span>
              </div>
            </div>
          </div>

          <div className="px-4 text-[10px] text-slate-600 space-y-1">
            <p>Police Speed Radar v1.0.0</p>
            <p>© 2026 Traffic Enforcement</p>
          </div>
        </aside>

        {/* Dynamic Inner Panel Body */}
        <main className="flex-1 overflow-y-auto p-6 bg-slate-900/50 relative z-10">
          
          {/* Active Siren Flashing Top Banner Notification */}
          {activeAlert && (
            <div className="mb-6 p-4 rounded-xl border border-red-500 bg-red-950/60 shadow-lg flex items-center justify-between animate-pulse-red-border text-white">
              <div className="flex items-center gap-4">
                <div className="p-3 bg-red-600 rounded-lg text-white">
                  <AlertTriangle size={24} className="animate-bounce" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold tracking-wide text-red-200 uppercase">HIGH SPEED VIOLATION CROSSING CAMERA</h3>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Vehicle: <span className="font-bold text-white">{activeAlert.vehicle_type}</span> | 
                    Plate: <span className="font-bold text-yellow-400">{activeAlert.plate_text}</span> | 
                    Speed: <span className="font-extrabold text-red-400">{activeAlert.speed_measured} km/h</span> (Limit {activeAlert.speed_limit})
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button 
                  onClick={() => {
                    const matchedViol = violations.find(v => v.id === activeAlert.id);
                    if (matchedViol) {
                      setSelectedViolation(matchedViol);
                    } else {
                      // Fetch detail dynamically
                      fetch(`/api/violations/${activeAlert.id}`, {
                        headers: { 'Authorization': `Bearer ${token}` }
                      }).then(r => r.json()).then(data => {
                        setSelectedViolation(data);
                      });
                    }
                  }}
                  className="px-4 py-2 bg-red-600 hover:bg-red-500 rounded-lg text-xs font-semibold shadow-md"
                >
                  Intercept / Review
                </button>
                <button 
                  onClick={() => setActiveAlert(null)}
                  className="p-2 rounded hover:bg-red-900/40 text-slate-400"
                >
                  <XCircle size={18} />
                </button>
              </div>
            </div>
          )}

          {/* TAB 1: OPERATIONS ROOM */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              
              {/* Telemetry Stats Card */}
              <div className="grid grid-cols-1 md:grid-cols-4 gap-5">
                <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 shadow-md flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Speeding Tickets logged</p>
                    <h3 className="text-2xl font-black mt-2 text-white">{analytics?.total_violations || 0}</h3>
                  </div>
                  <div className="p-3 bg-police-950 text-police-400 rounded-lg border border-police-900">
                    <FileText size={20} />
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 shadow-md flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Average Violator Speed</p>
                    <h3 className="text-2xl font-black mt-2 text-rose-400">{analytics?.average_violator_speed || 0} <span className="text-xs font-medium text-slate-400">km/h</span></h3>
                  </div>
                  <div className="p-3 bg-red-950/40 text-red-400 rounded-lg border border-red-900/40">
                    <Activity size={20} />
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 shadow-md flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Pending Approvals</p>
                    <h3 className="text-2xl font-black mt-2 text-amber-400">{analytics?.pending_violations || 0}</h3>
                  </div>
                  <div className="p-3 bg-amber-950/40 text-amber-400 rounded-lg border border-amber-900/40">
                    <AlertTriangle size={20} />
                  </div>
                </div>

                <div className="p-5 rounded-xl bg-slate-950 border border-slate-800 shadow-md flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Active Radar Nodes</p>
                    <h3 className="text-2xl font-black mt-2 text-emerald-400">{cameras.filter(c => c.status === 'online').length} <span className="text-xs font-semibold text-slate-500">/ {cameras.length}</span></h3>
                  </div>
                  <div className="p-3 bg-emerald-950/40 text-emerald-400 rounded-lg border border-emerald-900/40">
                    <Radio size={20} className="animate-pulse" />
                  </div>
                </div>
              </div>

              {/* Main Grid: Feed stream & Real-Time Events queue */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Simulated Camera live frame rendering */}
                <div className="lg:col-span-2 space-y-4">
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl shadow-lg">
                    <div className="flex items-center justify-between mb-4">
                      <div className="flex items-center gap-2">
                        <span className="w-3 h-3 rounded-full bg-red-600 animate-ping"></span>
                        <span className="text-sm font-bold text-white uppercase tracking-wider">LIVE HIGH-DEFINITION ENFORCEMENT STRIP</span>
                      </div>
                      
                      {/* Select camera selector */}
                      <select 
                        value={selectedCameraId}
                        onChange={e => setSelectedCameraId(e.target.value)}
                        className="bg-slate-900 text-xs text-white border border-slate-800 px-3 py-1.5 rounded focus:outline-none"
                      >
                        <option value="local-phone">📱 Local Phone Camera</option>
                        {cameras.map(c => (
                          <option key={c.id} value={c.id}>{c.id} - {c.location?.name || 'No Location'}</option>
                        ))}
                      </select>
                    </div>

                    {/* Image or Video live feed */}
                    <div className="bg-slate-900 aspect-video rounded-lg overflow-hidden border border-slate-800 flex items-center justify-center relative shadow-inner">
                      {selectedCameraId === 'local-phone' ? (
                        <div className="w-full h-full relative">
                          <video
                            ref={videoRef}
                            autoPlay
                            playsInline
                            muted
                            className="w-full h-full object-cover"
                          />
                          <canvas
                            ref={canvasRef}
                            className="absolute inset-0 w-full h-full pointer-events-none"
                          />
                          {localWarningFlash && (
                            <div className="absolute inset-0 bg-red-600/30 animate-pulse pointer-events-none flex items-center justify-center z-10">
                              <div className="bg-red-700 text-white font-black px-6 py-3 rounded-xl border-4 border-white text-xl uppercase tracking-widest shadow-2xl">
                                OVERSPEED VIOLATION!
                              </div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <img 
                          src={`/api/cameras/${selectedCameraId}/stream?t=${new Date().getTime()}`}
                          alt="HD Camera Feed"
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            // Fallback placeholder if server hasn't seeded or simulated cameras are resolving
                            e.currentTarget.src = "https://images.unsplash.com/photo-1541888946425-d81bb19240f5?auto=format&fit=crop&w=640&q=80";
                          }}
                        />
                      )}
                      <div className="absolute top-4 left-4 px-2 py-1 bg-black/75 rounded text-[10px] text-green-400 font-bold border border-green-500/30">
                        {selectedCameraId === 'local-phone' ? `CAM: PHONE | MODE: ${facingMode.toUpperCase()}` : 'FPS: 15.0'}
                      </div>
                    </div>
                  </div>

                  {selectedCameraId !== 'local-phone' && (
                    <div className="p-4 rounded-xl border border-slate-800 bg-slate-950 shadow-lg text-slate-200 text-xs space-y-3 mt-3">
                      <video ref={hiddenVideoRef} style={{ display: 'none' }} autoPlay playsInline muted />
                      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                        <div className="space-y-1">
                          <p className="font-extrabold uppercase text-police-400 tracking-wider flex items-center gap-1.5">
                            <Smartphone size={14} />
                            <span>Mobile Camera Radar Gun Mode</span>
                          </p>
                          <p className="text-[10px] text-slate-400">Stream your mobile phone's back camera to this node to run live speed detection.</p>
                        </div>
                        <div className="flex items-center gap-3 w-full md:w-auto">
                          {isUploadingStream ? (
                            <button
                              onClick={stopUploadingStream}
                              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded font-bold shadow-lg transition-colors flex items-center gap-1.5 w-full md:w-auto justify-center"
                            >
                              <span className="w-2 h-2 rounded-full bg-white animate-ping"></span>
                              <span>Stop Mobile Stream</span>
                            </button>
                          ) : (
                            <button
                              onClick={startUploadingStream}
                              className="px-4 py-2 bg-police-600 hover:bg-police-700 text-white rounded font-bold shadow-lg transition-colors flex items-center gap-1.5 w-full md:w-auto justify-center"
                            >
                              <span>🤳 Stream Phone Camera</span>
                            </button>
                          )}
                        </div>
                      </div>
                      {uploadStreamError && (
                        <p className="text-red-400 text-[10px] font-mono mt-1">{uploadStreamError}</p>
                      )}
                    </div>
                  )}

                  {/* Simulated controls for Local Device Camera */}
                  {selectedCameraId === 'local-phone' && (
                    <div className="p-5 rounded-xl border border-slate-800 bg-slate-950 shadow-lg text-slate-200 text-xs space-y-4">
                      <h4 className="font-extrabold uppercase text-police-400 tracking-wider flex items-center gap-1.5 pb-2 border-b border-slate-900">
                        <Smartphone size={14} />
                        <span>Local Phone Camera Radar Controller</span>
                      </h4>
                      
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Simulated Speed (km/h)</label>
                          <div className="flex items-center gap-3">
                            <input 
                              type="range" 
                              min="30" 
                              max="140" 
                              value={simulatedSpeed}
                              onChange={e => setSimulatedSpeed(parseInt(e.target.value))}
                              className="flex-1 accent-police-500 h-1 bg-slate-800 rounded-lg cursor-pointer"
                            />
                            <span className={`w-14 font-mono font-black text-center text-sm ${simulatedSpeed > 60 ? 'text-red-400' : 'text-emerald-400'}`}>
                              {simulatedSpeed} km/h
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Vehicle Classification</label>
                          <select 
                            value={simulatedVehicleType}
                            onChange={e => setSimulatedVehicleType(e.target.value)}
                            className="w-full bg-slate-900 border border-slate-850 px-3 py-2 rounded text-white focus:outline-none"
                          >
                            <option value="Car">Car</option>
                            <option value="Motorcycle">Motorcycle</option>
                            <option value="Bus">Bus</option>
                            <option value="Truck">Truck</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">License Plate Text</label>
                          <div className="flex gap-2">
                            <input 
                              type="text"
                              value={simulatedPlate}
                              onChange={e => setSimulatedPlate(e.target.value.toUpperCase())}
                              className="flex-1 bg-slate-900 border border-slate-850 px-3 py-2 rounded text-white focus:outline-none focus:ring-1 focus:ring-police-500 uppercase font-mono font-bold"
                            />
                            <button 
                              type="button"
                              onClick={() => {
                                // Random license plate generator
                                const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
                                const nums = '0123456789';
                                let randPlate = '';
                                for (let i = 0; i < 3; i++) randPlate += chars.charAt(Math.floor(Math.random() * chars.length));
                                randPlate += '-';
                                for (let i = 0; i < 4; i++) randPlate += nums.charAt(Math.floor(Math.random() * nums.length));
                                setSimulatedPlate(randPlate);
                              }}
                              className="px-3 bg-slate-900 border border-slate-850 text-slate-300 hover:text-white rounded"
                              title="Randomize plate"
                            >
                              <RefreshCw size={14} />
                            </button>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-3 pt-2">
                        <button 
                          type="button"
                          onClick={() => triggerLocalCapture()}
                          className="flex-1 py-2.5 bg-red-600 hover:bg-red-500 text-white text-xs font-bold rounded shadow-lg hover:shadow-red-950/50 transition-all flex items-center justify-center gap-2"
                        >
                          <AlertTriangle size={14} />
                          <span>TRIGGER RADAR VIOLATION</span>
                        </button>

                        <button 
                          type="button"
                          onClick={() => setFacingMode(prev => prev === 'user' ? 'environment' : 'user')}
                          className="px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 text-xs font-semibold rounded transition-all flex items-center justify-center gap-2"
                        >
                          <RefreshCw size={14} />
                          <span>Flip Camera ({facingMode === 'user' ? 'Front' : 'Back'})</span>
                        </button>

                        <label className="flex items-center gap-2 px-4 py-2.5 bg-slate-900/60 border border-slate-800 rounded text-xs select-none cursor-pointer">
                          <input 
                            type="checkbox" 
                            checked={autoDetectDemo} 
                            onChange={e => setAutoDetectDemo(e.target.checked)}
                            className="w-4 h-4 rounded text-police-600 bg-slate-950 border-slate-800 focus:ring-police-500"
                          />
                          <span className="font-semibold text-slate-300">Run Dynamic AI Auto-Tracker</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* Camera map pins coordinates */}
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl shadow-lg">
                    <h3 className="text-sm font-bold text-white mb-4 uppercase tracking-wider flex items-center gap-2">
                      <MapIcon size={16} className="text-police-400" />
                      <span>Interactive Camera Locations Map</span>
                    </h3>
                    
                    <div className="bg-slate-900 h-64 rounded-lg flex items-center justify-center text-slate-400 border border-slate-800 relative overflow-hidden">
                      {/* Interactive map display using absolute pins */}
                      <div className="absolute inset-0 bg-slate-900 flex flex-col justify-end p-4 z-10 bg-opacity-70">
                        <div className="grid grid-cols-3 gap-4 bg-slate-950/90 p-3 rounded-lg border border-slate-800">
                          {cameras.map(c => (
                            <div key={c.id} className="text-xs">
                              <p className="font-extrabold text-white flex items-center gap-1.5">
                                <span className={`w-2 h-2 rounded-full ${c.status === 'online' ? 'bg-emerald-400' : 'bg-rose-400'}`}></span>
                                {c.id}
                              </p>
                              <p className="text-[10px] text-slate-400">{c.location?.name || 'Road Limit: 60km/h'}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                      
                      {/* Graphical mock representing the map system layout */}
                      <div className="w-full h-full opacity-30 bg-cover bg-center" style={{ backgroundImage: `url('https://images.unsplash.com/photo-1524661135-423995f22d0b?auto=format&fit=crop&w=640&q=80')` }}></div>
                    </div>
                  </div>
                </div>

                {/* Real-time event ticker */}
                <div className="space-y-4">
                  <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl shadow-lg h-[650px] flex flex-col">
                    <h3 className="text-sm font-bold text-white mb-4 uppercase tracking-wider flex items-center gap-2 pb-3 border-b border-slate-900">
                      <Clock size={16} className="text-red-400" />
                      <span>Live Speed Telemetry Gate Feed</span>
                    </h3>

                    <div className="flex-1 overflow-y-auto space-y-3">
                      {recentReadings.length === 0 ? (
                        <div className="h-full flex flex-col items-center justify-center text-slate-500 text-xs gap-2 py-20 text-center">
                          <Radio size={24} className="animate-pulse" />
                          <p>Awaiting high-speed telemetry...</p>
                          <p className="text-[10px] text-slate-600">Simulated vehicles trigger this view on exceeding camera limits.</p>
                        </div>
                      ) : (
                        recentReadings.map((reading, index) => (
                          <div key={index} className="p-3 bg-slate-900 border border-slate-800 rounded-lg hover:border-red-500/50 transition-all flex justify-between items-center gap-3">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2">
                                <span className="px-1.5 py-0.5 bg-red-950 border border-red-800 text-[9px] text-red-400 font-extrabold rounded">VIOLATION</span>
                                <span className="text-[10px] font-bold text-white">{reading.plate_text}</span>
                              </div>
                              <p className="text-[10px] text-slate-400">
                                {reading.camera_id} | Lane {reading.lane} | {reading.vehicle_type}
                              </p>
                              <p className="text-[9px] text-slate-500">
                                {new Date(reading.timestamp).toLocaleTimeString()}
                              </p>
                            </div>
                            <div className="text-right">
                              <p className="text-base font-black text-red-500">+{reading.overspeed} <span className="text-[10px] font-semibold text-slate-400">km/h</span></p>
                              <p className="text-[10px] text-slate-300 font-medium">Logged {reading.speed_measured} km/h</p>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>

              </div>

            </div>
          )}

          {/* TAB 2: VIOLATION LOGS SEARCH / LIST */}
          {activeTab === 'violations' && (
            <div className="space-y-6">
              
              {/* Search filter panels */}
              <div className="p-4 bg-slate-950 border border-slate-800 rounded-xl shadow-md">
                <h3 className="text-sm font-bold text-white mb-4 uppercase tracking-wider flex items-center gap-2">
                  <Search size={16} className="text-police-400" />
                  <span>Evidence Vault Search Engine</span>
                </h3>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Plate Search</label>
                    <input 
                      type="text"
                      placeholder="e.g. ABC-1234"
                      value={filterPlate}
                      onChange={e => setFilterPlate(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 px-3 py-2 rounded text-xs text-white focus:outline-none focus:ring-1 focus:ring-police-500"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Status Check</label>
                    <select
                      value={filterStatus}
                      onChange={e => setFilterStatus(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 px-3 py-2 rounded text-xs text-white focus:outline-none focus:ring-1 focus:ring-police-500"
                    >
                      <option value="">All Statuses</option>
                      <option value="Pending">Pending Officer Review</option>
                      <option value="Approved">Approved / Issued</option>
                      <option value="Rejected">Rejected / Dismissed</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Vehicle Classification</label>
                    <select
                      value={filterType}
                      onChange={e => setFilterType(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 px-3 py-2 rounded text-xs text-white focus:outline-none focus:ring-1 focus:ring-police-500"
                    >
                      <option value="">All Classifications</option>
                      <option value="Car">Car</option>
                      <option value="Motorcycle">Motorcycle</option>
                      <option value="Bus">Bus</option>
                      <option value="Truck">Truck</option>
                      <option value="Van">Van</option>
                      <option value="Emergency">Emergency</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1.5">Camera Node</label>
                    <select
                      value={filterCamera}
                      onChange={e => setFilterCamera(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-800 px-3 py-2 rounded text-xs text-white focus:outline-none focus:ring-1 focus:ring-police-500"
                    >
                      <option value="">All Camera Nodes</option>
                      {cameras.map(c => (
                        <option key={c.id} value={c.id}>{c.id}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* Violations listing table */}
              <div className="bg-slate-950 border border-slate-800 rounded-xl shadow-md overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-900 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">Violations Database</h3>
                  <button 
                    onClick={fetchData} 
                    className="p-2 bg-slate-900 text-slate-300 hover:text-white rounded border border-slate-800"
                  >
                    <RefreshCw size={14} />
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-900 bg-slate-900/60 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                        <th className="p-4">Reference</th>
                        <th className="p-4">Plate Text</th>
                        <th className="p-4">Classification</th>
                        <th className="p-4">Camera / Lane</th>
                        <th className="p-4 text-right">Measured Speed</th>
                        <th className="p-4 text-right">Fine Issued</th>
                        <th className="p-4 text-center">Status</th>
                        <th className="p-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/40 text-xs text-slate-300">
                      {filteredViolations.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="p-12 text-center text-slate-500">
                            No violations found matching query filters.
                          </td>
                        </tr>
                      ) : (
                        filteredViolations.map((v) => {
                          const vehicle = v.speed_event.vehicle;
                          const plate = vehicle?.license_plates?.[0]?.plate_text || "NO-PLATE";
                          const limit = vehicle?.speed_events?.[0]?.camera?.location?.speed_limit || 60.0;
                          
                          return (
                            <tr key={v.id} className="hover:bg-slate-900/30 transition-all">
                              <td className="p-4 font-mono font-bold text-police-400">#{v.id}</td>
                              <td className="p-4 font-mono text-white font-semibold">{plate}</td>
                              <td className="p-4">{vehicle?.type}</td>
                              <td className="p-4">
                                {v.speed_event.camera_id} <span className="text-[10px] text-slate-500">Lane {v.speed_event.lane_number}</span>
                              </td>
                              <td className="p-4 text-right font-semibold">
                                <span className="text-red-400">{v.speed_event.speed_measured} km/h</span>
                                <span className="block text-[10px] text-slate-500">Limit: {limit} km/h</span>
                              </td>
                              <td className="p-4 text-right font-semibold">${v.base_fine}</td>
                              <td className="p-4 text-center">
                                <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold tracking-wider ${
                                  v.status === 'Approved' ? 'bg-emerald-950 border border-emerald-800 text-emerald-400' :
                                  v.status === 'Rejected' ? 'bg-rose-950 border border-rose-800 text-rose-400' :
                                  'bg-amber-950 border border-amber-800 text-amber-400'
                                }`}>
                                  {v.status === 'Pending' ? 'PENDING REVIEW' : v.status.toUpperCase()}
                                </span>
                              </td>
                              <td className="p-4 text-right space-x-2">
                                <button 
                                  onClick={() => {
                                    setSelectedViolation(v);
                                    setReviewComments(v.officer_comments || '');
                                  }}
                                  className="px-2.5 py-1 bg-slate-900 border border-slate-800 rounded text-[11px] font-medium text-slate-200 hover:text-white hover:bg-slate-800 transition-all"
                                >
                                  Details
                                </button>
                                <a 
                                  href={`/api/violations/${v.id}/pdf`}
                                  className="inline-block p-1 bg-police-950 border border-police-800 rounded text-police-400 hover:text-white transition-all"
                                  title="Download Evidence Packet PDF"
                                >
                                  <Download size={12} />
                                </a>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

          {/* TAB 3: ANALYTICS ROOM */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              
              {/* Analytics Top widgets */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                
                {/* Hourly speed volume logs */}
                <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl shadow-lg">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider mb-4">Traffic Violations Timeline (Hourly)</h3>
                  <div className="h-64">
                    {analytics?.hourly_trends?.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={analytics.hourly_trends} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                          <defs>
                            <linearGradient id="colorCount" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#ef4444" stopOpacity={0.8}/>
                              <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="hour" stroke="#94a3b8" fontSize={9} />
                          <YAxis stroke="#94a3b8" fontSize={9} />
                          <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155' }} />
                          <Area type="monotone" dataKey="count" stroke="#ef4444" fillOpacity={1} fill="url(#colorCount)" name="Violations count" />
                        </AreaChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">Awaiting charts telemetry...</div>
                    )}
                  </div>
                </div>

                {/* Vehicle classification chart */}
                <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl shadow-lg">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider mb-4">Offender Vehicle Distribution</h3>
                  <div className="h-64 flex items-center justify-center">
                    {analytics?.vehicle_distribution?.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={analytics.vehicle_distribution}
                            cx="50%"
                            cy="50%"
                            labelLine={false}
                            label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                            outerRadius={80}
                            fill="#8884d8"
                            dataKey="count"
                            nameKey="type"
                          >
                            {analytics.vehicle_distribution.map((_entry: any, index: number) => (
                              <Cell key={`cell-${index}`} fill={['#3b82f6', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#ef4444'][index % 6]} />
                            ))}
                          </Pie>
                          <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155' }} />
                        </PieChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">Awaiting charts telemetry...</div>
                    )}
                  </div>
                </div>

                {/* Top Speeds by location Bar */}
                <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl shadow-lg">
                  <h3 className="text-xs font-bold text-white uppercase tracking-wider mb-4">Top Violation hotspots</h3>
                  <div className="h-64">
                    {analytics?.top_locations?.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={analytics.top_locations} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                          <XAxis dataKey="name" stroke="#94a3b8" fontSize={9} />
                          <YAxis stroke="#94a3b8" fontSize={9} />
                          <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #334155' }} />
                          <Bar dataKey="count" fill="#3b82f6" name="Tickets count">
                            {analytics.top_locations.map((_entry: any, index: number) => (
                              <Cell key={`cell-${index}`} fill="#3c63db" />
                            ))}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">Awaiting charts telemetry...</div>
                    )}
                  </div>
                </div>

              </div>

              {/* Offenders Table Reports */}
              <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl shadow-lg">
                <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-900">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider">Top Recurrent Offenders Summary</h3>
                  <button className="flex items-center gap-2 px-3 py-1.5 bg-slate-900 border border-slate-800 text-xs font-medium text-slate-300 rounded hover:text-white">
                    <Printer size={12} />
                    <span>Print Report</span>
                  </button>
                </div>
                
                {/* List some mock offenders for realistic printout */}
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="text-slate-400 font-bold uppercase tracking-widest text-[9px] border-b border-slate-900 bg-slate-900/30">
                        <th className="p-3">Rank</th>
                        <th className="p-3">License Plate</th>
                        <th className="p-3">Logged Vehicles Count</th>
                        <th className="p-3 text-right">Avg Overspeed Amount</th>
                        <th className="p-3 text-right">Est Penalty Points</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/40 text-slate-300">
                      <tr>
                        <td className="p-3 font-bold">#1</td>
                        <td className="p-3 font-mono text-white font-semibold">TQX-9018</td>
                        <td className="p-3">4 offenses</td>
                        <td className="p-3 text-right text-red-400">+34.2 km/h</td>
                        <td className="p-3 text-right font-extrabold text-amber-500">12 pt</td>
                      </tr>
                      <tr>
                        <td className="p-3 font-bold">#2</td>
                        <td className="p-3 font-mono text-white font-semibold">PLK-2018</td>
                        <td className="p-3">3 offenses</td>
                        <td className="p-3 text-right text-red-400">+22.1 km/h</td>
                        <td className="p-3 text-right font-extrabold text-amber-500">6 pt</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          )}

          {/* TAB 4: CAMERA CONFIGURATION */}
          {activeTab === 'cameras' && (
            <div className="space-y-6">
              
              {/* Top registration bar (Admin only) */}
              <div className="flex justify-between items-center">
                <h2 className="text-base font-bold text-white uppercase tracking-wider">Speed Detector Node Terminals</h2>
                {currentUser.role === 'Administrator' && (
                  <div className="flex gap-3">
                    <button 
                      onClick={() => setShowAddLoc(true)}
                      className="flex items-center gap-2 px-3 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded border border-slate-800 transition-all"
                    >
                      <Plus size={16} />
                      <span>Add Location</span>
                    </button>
                    <button 
                      onClick={() => setShowAddCam(true)}
                      className="flex items-center gap-2 px-3 py-2 bg-police-600 hover:bg-police-500 text-white text-xs font-semibold rounded transition-all shadow-md"
                    >
                      <Plus size={16} />
                      <span>Register Camera</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Cameras lists grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {cameras.map((c) => (
                  <div key={c.id} className="p-5 bg-slate-950 border border-slate-800 rounded-xl shadow-lg relative overflow-hidden flex flex-col justify-between">
                    
                    {/* Status accent bars */}
                    <div className={`absolute top-0 left-0 right-0 h-1 ${c.status === 'online' ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`}></div>

                    <div className="space-y-4">
                      <div className="flex justify-between items-start">
                        <div>
                          <h3 className="font-extrabold text-base text-white">{c.id}</h3>
                          <p className="text-[10px] text-slate-500">S/N: {c.serial_number}</p>
                        </div>
                        <span className={`px-2 py-0.5 rounded text-[9px] font-extrabold ${c.status === 'online' ? 'bg-emerald-950 text-emerald-400 border border-emerald-900' : 'bg-rose-950 text-rose-400 border border-rose-900'}`}>
                          {c.status.toUpperCase()}
                        </span>
                      </div>

                      <div className="space-y-2 border-y border-slate-900 py-3 text-xs text-slate-300">
                        <div className="flex justify-between">
                          <span className="text-slate-500">Model:</span>
                          <span className="font-medium text-slate-200">{c.model}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Address IP:</span>
                          <span className="font-mono text-slate-200">{c.ip_address}:{c.port}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Location Area:</span>
                          <span className="font-medium text-slate-200">{c.location?.name || 'Unassigned'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Authorized limit:</span>
                          <span className="font-extrabold text-emerald-400">{c.location?.speed_limit || 60} km/h</span>
                        </div>
                      </div>

                      {/* Storage info bar */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-bold text-slate-400">
                          <span>Local disk capacity</span>
                          <span>{c.storage_used_gb.toFixed(1)} GB / {c.storage_total_gb} GB</span>
                        </div>
                        <div className="h-1.5 bg-slate-900 rounded-full overflow-hidden">
                          <div 
                            className="bg-police-600 h-full transition-all duration-500" 
                            style={{ width: `${(c.storage_used_gb / c.storage_total_gb) * 100}%` }}
                          ></div>
                        </div>
                      </div>
                    </div>

                    <div className="mt-5 flex gap-2 pt-3 border-t border-slate-900">
                      <button 
                        onClick={() => setSelectedCameraId(c.id)}
                        className="flex-1 py-1.5 bg-slate-900 hover:bg-slate-800 text-center text-xs font-semibold rounded border border-slate-800 transition-all text-slate-200"
                      >
                        Inspect Feed
                      </button>
                    </div>

                  </div>
                ))}
              </div>

            </div>
          )}

          {/* TAB 5: SYSTEM AUDIT LOGS */}
          {activeTab === 'logs' && (
            <div className="space-y-6">
              <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl shadow-lg">
                <div className="pb-4 border-b border-slate-900 mb-4 flex justify-between items-center">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <Database size={16} className="text-amber-400" />
                    <span>Officer Chain-of-Custody & Audit Logs</span>
                  </h3>
                  <p className="text-[10px] text-slate-500">SECURE IMMUTABLE AUDITING TRACKING SYSTEM</p>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="text-slate-400 font-bold uppercase tracking-widest text-[9px] border-b border-slate-900 bg-slate-900/30">
                        <th className="p-3">Log Reference</th>
                        <th className="p-3">User Admin</th>
                        <th className="p-3">Security Action</th>
                        <th className="p-3">Action Target</th>
                        <th className="p-3">Date & Time</th>
                        <th className="p-3">Transaction Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-900/40 text-slate-300">
                      {auditLogs.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-12 text-center text-slate-500">
                            No logs registered in system database yet.
                          </td>
                        </tr>
                      ) : (
                        auditLogs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-900/10">
                            <td className="p-3 font-mono text-slate-500">#{log.id}</td>
                            <td className="p-3 font-bold text-white">{log.user?.full_name || 'System Server'}</td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 bg-slate-900 rounded text-[10px] font-bold text-amber-400 border border-slate-800">
                                {log.action}
                              </span>
                            </td>
                            <td className="p-3 uppercase font-medium">{log.target_type || 'system'} #{log.target_id || ''}</td>
                            <td className="p-3 text-slate-500">{new Date(log.timestamp).toLocaleString()}</td>
                            <td className="p-3 text-slate-400">{log.details}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 6: SYSTEM CONFIGURATION SETTINGS */}
          {activeTab === 'settings' && currentUser.role === 'Administrator' && (
            <div className="space-y-6">
              <div className="p-5 bg-slate-950 border border-slate-800 rounded-xl shadow-lg">
                <div className="pb-4 border-b border-slate-900 mb-4 flex justify-between items-center">
                  <h3 className="text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                    <SettingsIcon size={16} className="text-police-400" />
                    <span>System Configuration Controls</span>
                  </h3>
                  <p className="text-[10px] text-slate-500">REAL-TIME OVER-THE-AIR PARAMETER UPDATE</p>
                </div>

                <div className="space-y-4">
                  {settings.length === 0 ? (
                    <div className="p-12 text-center text-slate-500">
                      No system settings loaded.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-6">
                      {settings.map((setting) => (
                        <div key={setting.id} className="p-4 bg-slate-900 border border-slate-800 rounded-lg flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                          <div className="space-y-1 max-w-xl">
                            <p className="text-xs font-bold text-white font-mono uppercase">{setting.key.replace(/_/g, ' ')}</p>
                            <p className="text-[11px] text-slate-400">{setting.description}</p>
                          </div>
                          <div className="flex items-center gap-3 w-full md:w-auto">
                            {setting.key === 'camera_input_source' ? (
                              <div className="flex flex-col gap-2 w-full md:w-auto">
                                <select
                                  value={['simulation', '0', 'static/evidence/sample_highway.mp4'].includes(setting.value) ? setting.value : 'custom'}
                                  onChange={(e) => {
                                    handleUpdateSetting(setting.key, e.target.value);
                                  }}
                                  className="bg-slate-950 text-xs text-white border border-slate-800 px-3 py-2 rounded focus:outline-none w-full md:w-72"
                                >
                                  <option value="simulation">🖥️ Simulation Mode</option>
                                  <option value="0">📷 USB Webcam (device 0)</option>
                                  <option value="static/evidence/sample_highway.mp4">🎬 Sample Highway Video</option>
                                  <option value="custom">📱 IP Camera / RTSP / Custom URL</option>
                                </select>
                                {(!['simulation', '0', 'static/evidence/sample_highway.mp4'].includes(setting.value) || setting.value === 'custom') && (
                                  <div className="space-y-2">
                                    <input
                                      type="text"
                                      defaultValue={setting.value === 'custom' ? '' : setting.value}
                                      placeholder="http://192.168.x.x:8080/video or rtsp://..."
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' && e.currentTarget.value) {
                                          handleUpdateSetting(setting.key, e.currentTarget.value);
                                        }
                                      }}
                                      onBlur={(e) => {
                                        if (e.target.value && e.target.value !== setting.value) {
                                          handleUpdateSetting(setting.key, e.target.value);
                                        }
                                      }}
                                      className="bg-slate-950 text-xs text-white border border-slate-800 px-3 py-2 rounded focus:outline-none w-full font-mono"
                                    />
                                    <div className="text-[9px] text-slate-500 leading-relaxed space-y-1">
                                      <p><strong className="text-police-400">📱 Phone Camera:</strong> Install <strong>"IP Webcam"</strong> app (Android) → Start Server → use: <code className="text-emerald-400">http://PHONE_IP:8080/video</code></p>
                                      <p><strong className="text-police-400">📹 RTSP Camera:</strong> Use: <code className="text-emerald-400">rtsp://user:pass@CAMERA_IP:554/stream</code></p>
                                      <p><strong className="text-police-400">🌐 MJPEG Stream:</strong> Use: <code className="text-emerald-400">http://CAMERA_IP/mjpeg</code></p>
                                    </div>
                                  </div>
                                )}
                              </div>
                            ) : setting.key === 'auto_approve_violations' || setting.key === 'email_notifications_enabled' ? (
                              <select
                                value={setting.value}
                                onChange={(e) => handleUpdateSetting(setting.key, e.target.value)}
                                className="bg-slate-950 text-xs text-white border border-slate-800 px-3 py-2 rounded focus:outline-none w-full md:w-32"
                              >
                                <option value="true">ENABLED</option>
                                <option value="false">DISABLED</option>
                              </select>
                            ) : (
                              <div className="flex gap-2 w-full font-mono">
                                <input
                                  type="text"
                                  defaultValue={setting.value}
                                  onBlur={(e) => {
                                    if (e.target.value !== setting.value) {
                                      handleUpdateSetting(setting.key, e.target.value);
                                    }
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      handleUpdateSetting(setting.key, e.currentTarget.value);
                                    }
                                  }}
                                  className="bg-slate-950 text-xs text-white border border-slate-800 px-3 py-2 rounded focus:outline-none w-full md:w-32 font-bold font-mono"
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

        </main>

      </div>

      {/* MODAL WINDOW: VIOLATION DETAIL PACKET / REVIEW WORKFLOW */}
      {selectedViolation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-4xl p-6 bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl relative max-h-[90vh] overflow-y-auto space-y-6 text-slate-200">
            
            {/* Header info */}
            <div className="flex justify-between items-start pb-4 border-b border-slate-900">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-black text-white">VIOLATION REPORT LOG #{selectedViolation.id}</h2>
                  <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold tracking-wider ${
                    selectedViolation.status === 'Approved' ? 'bg-emerald-950 border border-emerald-800 text-emerald-400' :
                    selectedViolation.status === 'Rejected' ? 'bg-rose-950 border border-rose-800 text-rose-400' :
                    'bg-amber-950 border border-amber-800 text-amber-400'
                  }`}>
                    {selectedViolation.status === 'Pending' ? 'PENDING DECISION' : selectedViolation.status.toUpperCase()}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 mt-1">Tamper-Proof Code Hash: <span className="font-mono text-slate-400">{selectedViolation.tamper_proof_id}</span></p>
              </div>
              <button 
                onClick={() => setSelectedViolation(null)}
                className="p-1 hover:bg-slate-900 rounded text-slate-400 hover:text-white transition-all"
              >
                <XCircle size={22} />
              </button>
            </div>

            {/* Content grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              
              {/* Left Column: Visual Evidences */}
              <div className="space-y-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Captured High-Definition Images</h3>
                
                {/* Full vehicle photo */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Full Vehicle Telemetry Scene</label>
                  <div className="bg-slate-900 border border-slate-800 rounded-lg overflow-hidden aspect-video relative flex items-center justify-center">
                    <img 
                      src={selectedViolation.evidence.find(e => e.type === 'vehicle_photo')?.file_path || ''}
                      alt="Telemetry Screen"
                      className="w-full h-full object-cover"
                      onError={e => {
                        e.currentTarget.src = "https://images.unsplash.com/photo-1541888946425-d81bb19240f5?auto=format&fit=crop&w=640&q=80";
                      }}
                    />
                  </div>
                </div>

                {/* Plate Crop details */}
                <div className="flex gap-4">
                  <div className="flex-1 space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">License Plate Crop</label>
                    <div className="bg-slate-900 border border-slate-800 rounded-lg p-2 flex items-center justify-center h-16">
                      <img 
                        src={selectedViolation.evidence.find(e => e.type === 'plate_photo')?.file_path || ''}
                        alt="Plate Crop"
                        className="max-h-full object-contain"
                        onError={e => {
                          e.currentTarget.src = "";
                        }}
                      />
                    </div>
                  </div>
                  
                  <div className="flex-1 justify-center flex flex-col bg-slate-900/50 p-3 rounded-lg border border-slate-900">
                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Confidence Scores</p>
                    <div className="mt-2 space-y-1 text-xs">
                      <div className="flex justify-between">
                        <span>Radar Telemetry:</span>
                        <span className="font-bold text-emerald-400">{(selectedViolation.speed_event.radar_confidence * 100).toFixed(0)}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span>ALPR OCR:</span>
                        <span className="font-bold text-emerald-400">96%</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Telemetry info & Review form */}
              <div className="space-y-6 flex flex-col justify-between">
                <div className="space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Telemetry Data Fields</h3>
                  
                  <div className="grid grid-cols-2 gap-4 bg-slate-900/60 p-4 rounded-xl border border-slate-900 text-xs">
                    <div>
                      <span className="text-slate-500 block mb-1">Measured Speed:</span>
                      <span className="text-lg font-black text-rose-500">{selectedViolation.speed_event.speed_measured} km/h</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block mb-1">Lane Identifier:</span>
                      <span className="text-lg font-black text-white">Lane {selectedViolation.speed_event.lane_number}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-950">
                      <span className="text-slate-500 block mb-1">Allowed Limit:</span>
                      <span className="font-bold text-slate-200">60 km/h</span>
                    </div>
                    <div className="pt-2 border-t border-slate-950">
                      <span className="text-slate-500 block mb-1">Amount Overspeed:</span>
                      <span className="font-bold text-red-400">+{selectedViolation.overspeed_amount} km/h</span>
                    </div>
                    <div className="pt-2 border-t border-slate-950">
                      <span className="text-slate-500 block mb-1">Vehicle Classification:</span>
                      <span className="font-bold text-slate-200">{selectedViolation.speed_event.vehicle?.type}</span>
                    </div>
                    <div className="pt-2 border-t border-slate-950">
                      <span className="text-slate-500 block mb-1">Enforcement Station:</span>
                      <span className="font-bold text-slate-200">{selectedViolation.speed_event.camera_id}</span>
                    </div>
                  </div>
                </div>

                {/* Status audit logs */}
                {selectedViolation.reviewer && (
                  <div className="p-3 bg-slate-900 rounded-lg text-xs space-y-1.5 border border-slate-900">
                    <p className="font-bold text-white flex items-center gap-1.5">
                      <CheckCircle size={14} className="text-emerald-400" />
                      <span>Approved by Officer</span>
                    </p>
                    <p className="text-slate-400">Officer Name: {selectedViolation.reviewer.full_name}</p>
                    <p className="text-slate-400 font-medium">Comments: "{selectedViolation.officer_comments}"</p>
                  </div>
                )}

                {/* Decisive Review Actions (Pending state options) */}
                {selectedViolation.status === 'Pending' && (
                  <div className="space-y-3 pt-4 border-t border-slate-900">
                    <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest">Officer Statement / Comments</label>
                    <textarea 
                      value={reviewComments}
                      onChange={e => setReviewComments(e.target.value)}
                      placeholder="Add legal citations, vehicle features, or dismissal reasons here..."
                      className="w-full bg-slate-900 border border-slate-800 rounded p-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:ring-1 focus:ring-police-500 h-20"
                    ></textarea>

                    <div className="flex gap-3">
                      <button 
                        onClick={() => handleReviewViolation('Rejected')}
                        className="flex-1 py-2.5 bg-rose-950 hover:bg-rose-900 text-rose-300 hover:text-white border border-rose-800 text-xs font-semibold rounded transition-all"
                      >
                        Dismiss / Reject Evidence
                      </button>
                      <button 
                        onClick={() => handleReviewViolation('Approved')}
                        className="flex-1 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold rounded transition-all shadow-md shadow-emerald-950"
                      >
                        Approve / Issue citation
                      </button>
                    </div>
                  </div>
                )}
                
                {/* Print/Download Action links */}
                <div className="flex gap-2">
                  <a 
                    href={`/api/violations/${selectedViolation.id}/pdf`}
                    className="flex-1 flex items-center justify-center gap-2 py-2 bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white rounded border border-slate-800 text-xs font-semibold"
                  >
                    <Printer size={14} />
                    <span>Download PDF Citation Pack</span>
                  </a>
                </div>

              </div>

            </div>

          </div>
        </div>
      )}

      {/* DIALOG: REGISTER NEW CAMERA NODE */}
      {showAddCam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-md p-6 bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl relative text-slate-200">
            <div className="flex justify-between items-center pb-3 border-b border-slate-900 mb-4">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">Register Radar Camera Node</h2>
              <button onClick={() => setShowAddCam(false)} className="text-slate-500 hover:text-white"><XCircle size={18} /></button>
            </div>
            
            <form onSubmit={handleAddCamera} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1.5">Camera Node ID</label>
                <input 
                  type="text" 
                  value={newCamId}
                  onChange={e => setNewCamId(e.target.value)}
                  placeholder="e.g. CAM-004"
                  className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none focus:ring-1 focus:ring-police-500"
                  required
                />
              </div>
              
              <div>
                <label className="block text-slate-400 mb-1.5">Serial Number</label>
                <input 
                  type="text" 
                  value={newCamSerial}
                  onChange={e => setNewCamSerial(e.target.value)}
                  placeholder="e.g. SN-890184"
                  className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none focus:ring-1 focus:ring-police-500"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1.5">Camera Model</label>
                <input 
                  type="text" 
                  value={newCamModel}
                  onChange={e => setNewCamModel(e.target.value)}
                  placeholder="e.g. Edge-Vision-Radar-X"
                  className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none focus:ring-1 focus:ring-police-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1.5">IP Address</label>
                  <input 
                    type="text" 
                    value={newCamIP}
                    onChange={e => setNewCamIP(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1.5">Stream Port</label>
                  <input 
                    type="number" 
                    value={newCamPort}
                    onChange={e => setNewCamPort(parseInt(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1.5">Assigned Target Location</label>
                <select
                  value={newCamLocId}
                  onChange={e => setNewCamLocId(parseInt(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none"
                >
                  {locations.map(l => (
                    <option key={l.id} value={l.id}>{l.name} (Road limit: {l.speed_limit} km/h)</option>
                  ))}
                </select>
              </div>

              <button 
                type="submit" 
                className="w-full py-2.5 bg-police-600 hover:bg-police-500 text-white rounded font-semibold transition-all shadow-md shadow-police-950"
              >
                Register Camera Station
              </button>
            </form>
          </div>
        </div>
      )}

      {/* DIALOG: ADD LOCATION */}
      {showAddLoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80 backdrop-blur-sm">
          <div className="w-full max-w-md p-6 bg-slate-950 border border-slate-800 rounded-2xl shadow-2xl relative text-slate-200">
            <div className="flex justify-between items-center pb-3 border-b border-slate-900 mb-4">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">Configure Installation Location</h2>
              <button onClick={() => setShowAddLoc(false)} className="text-slate-500 hover:text-white"><XCircle size={18} /></button>
            </div>

            <form onSubmit={handleAddLocation} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1.5">Location Name / Segment</label>
                <input 
                  type="text" 
                  value={newLocName}
                  onChange={e => setNewLocName(e.target.value)}
                  placeholder="e.g. Broadway & 42nd Ave Intersection"
                  className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1.5">Road Identifier</label>
                <input 
                  type="text" 
                  value={newLocRoad}
                  onChange={e => setNewLocRoad(e.target.value)}
                  placeholder="e.g. Broadway Highway"
                  className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none"
                  required
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1.5">Latitude</label>
                  <input 
                    type="number" 
                    step="0.0001"
                    value={newLocLat}
                    onChange={e => setNewLocLat(parseFloat(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1.5">Longitude</label>
                  <input 
                    type="number" 
                    step="0.0001"
                    value={newLocLon}
                    onChange={e => setNewLocLon(parseFloat(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1.5">Speed Limit (km/h)</label>
                  <input 
                    type="number" 
                    value={newLocLimit}
                    onChange={e => setNewLocLimit(parseInt(e.target.value))}
                    className="w-full bg-slate-900 border border-slate-800 p-2.5 rounded text-white focus:outline-none"
                    required
                  />
                </div>
              </div>

              <button 
                type="submit" 
                className="w-full py-2.5 bg-police-600 hover:bg-police-500 text-white rounded font-semibold transition-all shadow-md"
              >
                Add Roadway Segment
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}

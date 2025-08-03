import React, { useState, useRef, useEffect } from 'react';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { motion, AnimatePresence } from 'framer-motion';
import { FiDownload, FiUpload, FiSettings, FiPlay, FiPause, FiX, FiCheck, FiLoader, FiVideo, FiMusic } from 'react-icons/fi';
import './App.css';

const App = () => {
  const [url, setUrl] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [videoInfo, setVideoInfo] = useState(null);
  const [selectedFormat, setSelectedFormat] = useState('mp4');
  const [selectedQuality, setSelectedQuality] = useState('720p');
  const [audioOnly, setAudioOnly] = useState(false);
  const [progress, setProgress] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [downloadReady, setDownloadReady] = useState(false);
  const [processedVideoUrl, setProcessedVideoUrl] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const [error, setError] = useState('');
  const [ffmpegLoaded, setFfmpegLoaded] = useState(false);

  const ffmpegRef = useRef(new FFmpeg());
  const videoRef = useRef(null);

  const videoFormats = ['mp4', 'webm', 'avi', 'mkv'];
  const audioFormats = ['mp3', 'aac', 'wav', 'ogg'];
  const qualityOptions = ['144p', '240p', '360p', '480p', '720p', '1080p'];

  // Initialize FFmpeg
  useEffect(() => {
    const loadFFmpeg = async () => {
      const ffmpeg = ffmpegRef.current;
      
      try {
        console.log('Loading FFmpeg...');
        
        // Use CDN URLs without toBlobURL for better compatibility
        await ffmpeg.load({
          coreURL: 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd/ffmpeg-core.js',
          wasmURL: 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd/ffmpeg-core.wasm'
        });
        
        console.log('FFmpeg loaded successfully');
        setFfmpegLoaded(true);
        setError(''); // Clear any previous errors
      } catch (error) {
        console.error('FFmpeg load error:', error);
        
        // Try alternative loading method
        try {
          console.log('Trying alternative FFmpeg loading...');
          const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/umd';
          
          await ffmpeg.load({
            coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
            wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
          });
          
          console.log('FFmpeg loaded with alternative method');
          setFfmpegLoaded(true);
          setError('');
        } catch (altError) {
          console.error('Alternative FFmpeg load also failed:', altError);
          setError('FFmpeg is temporarily unavailable. You can still upload files, but conversion will be limited. Please refresh to try again.');
        }
      }
    };

    // Add a small delay to ensure the component is fully mounted
    const timeoutId = setTimeout(() => {
      loadFFmpeg();
    }, 1000);

    return () => clearTimeout(timeoutId);
  }, []);

  // Extract video info from URL
  const extractVideoInfo = async (videoUrl) => {
    setIsLoading(true);
    setError('');
    
    try {
      const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
      const response = await fetch(`${BACKEND_URL}/api/extract-info`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ url: videoUrl })
      });
      
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }
      
      const videoInfo = await response.json();
      setVideoInfo(videoInfo);
      
    } catch (err) {
      console.error('Video extraction error:', err);
      setError('Failed to fetch video information. Please check the URL and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Process video with FFmpeg
  const processVideo = async (inputFile) => {
    if (!ffmpegLoaded) {
      setError('FFmpeg is not loaded yet. Please wait and try again.');
      return;
    }

    setIsProcessing(true);
    setProgress(0);
    setError('');

    try {
      const ffmpeg = ffmpegRef.current;
      
      // Progress tracking
      ffmpeg.on('progress', ({ progress }) => {
        setProgress(Math.round(progress * 100));
      });

      // Write input file to FFmpeg filesystem
      const inputData = await fetchFile(inputFile);
      await ffmpeg.writeFile('input.mp4', inputData);

      // Build FFmpeg command based on selected options
      let outputFileName = `output.${audioOnly ? 'mp3' : selectedFormat}`;
      let command = ['-i', 'input.mp4'];

      if (audioOnly) {
        command.push('-vn', '-acodec', 'libmp3lame', '-ab', '192k');
      } else {
        // Video conversion with quality settings
        const qualityMap = {
          '144p': '256x144',
          '240p': '426x240', 
          '360p': '640x360',
          '480p': '854x480',
          '720p': '1280x720',
          '1080p': '1920x1080'
        };
        
        if (qualityMap[selectedQuality]) {
          command.push('-s', qualityMap[selectedQuality]);
        }
        
        command.push('-c:v', 'libx264', '-c:a', 'aac');
      }

      command.push(outputFileName);

      // Execute FFmpeg command
      await ffmpeg.exec(command);

      // Read the output file
      const outputData = await ffmpeg.readFile(outputFileName);
      const outputBlob = new Blob([outputData], { 
        type: audioOnly ? 'audio/mpeg' : `video/${selectedFormat}` 
      });
      
      const outputUrl = URL.createObjectURL(outputBlob);
      setProcessedVideoUrl(outputUrl);
      setDownloadReady(true);
      
    } catch (err) {
      setError('Video processing failed. Please try again with a different format or quality.');
      console.error('Processing error:', err);
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle file upload
  const handleFileUpload = (event) => {
    const file = event.target.files[0];
    if (file) {
      processVideo(file);
    }
  };

  // Handle URL submission
  const handleUrlSubmit = (e) => {
    e.preventDefault();
    if (url.trim()) {
      extractVideoInfo(url.trim());
    }
  };

  // Download processed file
  const downloadFile = () => {
    if (processedVideoUrl) {
      const link = document.createElement('a');
      link.href = processedVideoUrl;
      link.download = `converted.${audioOnly ? 'mp3' : selectedFormat}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-black to-gray-800 text-white">
      {/* Header with Logo Animation */}
      <motion.header 
        className="p-6 text-center border-b border-gray-800"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.8 }}
      >
        <motion.div 
          className="flex items-center justify-center mb-4"
          whileHover={{ scale: 1.05 }}
          transition={{ type: "spring", stiffness: 300 }}
        >
          <div className="w-12 h-12 bg-gradient-to-r from-purple-500 to-pink-500 rounded-xl mr-3 flex items-center justify-center">
            <FiVideo className="text-2xl" />
          </div>
          <h1 className="text-3xl font-bold bg-gradient-to-r from-purple-400 to-pink-400 bg-clip-text text-transparent">
            Video Converter PWA
          </h1>
        </motion.div>
        <p className="text-gray-400">Privacy-first video & audio converter - No signup required</p>
      </motion.header>

      {/* Main Content */}
      <div className="max-w-4xl mx-auto p-6 space-y-8">
        
        {/* URL Input Section */}
        <motion.div 
          className="bg-gray-800/50 backdrop-blur-sm rounded-2xl p-6 border border-gray-700"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          <h2 className="text-xl font-semibold mb-4 flex items-center">
            <FiDownload className="mr-2 text-purple-400" />
            Convert from URL
          </h2>
          
          <form onSubmit={handleUrlSubmit} className="space-y-4">
            <div className="flex gap-3">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="Paste video URL (YouTube, TikTok, Instagram, etc.)"
                className="flex-1 bg-gray-900/50 border border-gray-600 rounded-xl px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 focus:ring-2 focus:ring-purple-500/20"
                required
              />
              <button
                type="submit"
                disabled={isLoading || !url.trim()}
                className="px-6 py-3 bg-gradient-to-r from-purple-500 to-pink-500 rounded-xl font-semibold disabled:opacity-50 disabled:cursor-not-allowed hover:shadow-lg transition-all duration-200"
              >
                {isLoading ? <FiLoader className="animate-spin" /> : 'Fetch'}
              </button>
            </div>
          </form>
        </motion.div>

        {/* File Upload Section */}
        <motion.div 
          className="bg-gray-800/50 backdrop-blur-sm rounded-2xl p-6 border border-gray-700"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
        >
          <h2 className="text-xl font-semibold mb-4 flex items-center">
            <FiUpload className="mr-2 text-purple-400" />
            Upload & Convert
          </h2>
          
          <div className="border-2 border-dashed border-gray-600 rounded-xl p-8 text-center hover:border-purple-500 transition-colors">
            <input
              type="file"
              accept="video/*,audio/*"
              onChange={handleFileUpload}
              className="hidden"
              id="file-upload"
            />
            <label 
              htmlFor="file-upload" 
              className="cursor-pointer block"
            >
              <div className="w-16 h-16 mx-auto mb-4 bg-gray-700 rounded-full flex items-center justify-center">
                <FiUpload className="text-2xl text-purple-400" />
              </div>
              <p className="text-lg font-medium">Click to upload video/audio file</p>
              <p className="text-gray-400 text-sm mt-1">Supports MP4, AVI, MOV, MP3, WAV and more</p>
            </label>
          </div>
        </motion.div>

        {/* Video Info & Settings */}
        <AnimatePresence>
          {videoInfo && (
            <motion.div 
              className="bg-gray-800/50 backdrop-blur-sm rounded-2xl p-6 border border-gray-700"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <div className="flex flex-col md:flex-row gap-6">
                {/* Video Preview */}
                <div className="md:w-1/3">
                  <img 
                    src={videoInfo.thumbnail}
                    alt="Video thumbnail"
                    className="w-full rounded-lg"
                  />
                  <h3 className="font-semibold mt-3 text-sm">{videoInfo.title}</h3>
                  <p className="text-gray-400 text-sm">Duration: {videoInfo.duration}</p>
                </div>

                {/* Settings Panel */}
                <div className="md:w-2/3 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-semibold">Conversion Settings</h3>
                    <button
                      onClick={() => setShowSettings(!showSettings)}
                      className="p-2 text-gray-400 hover:text-white"
                    >
                      <FiSettings className={`transform transition-transform ${showSettings ? 'rotate-180' : ''}`} />
                    </button>
                  </div>

                  {/* Format Selection */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-2">Output Type</label>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setAudioOnly(false)}
                          className={`flex-1 py-2 px-4 rounded-lg border transition-all ${
                            !audioOnly 
                              ? 'bg-purple-600 border-purple-500 text-white' 
                              : 'bg-gray-800 border-gray-600 text-gray-400 hover:border-gray-500'
                          }`}
                        >
                          <FiVideo className="mx-auto mb-1" />
                          Video
                        </button>
                        <button
                          onClick={() => setAudioOnly(true)}
                          className={`flex-1 py-2 px-4 rounded-lg border transition-all ${
                            audioOnly 
                              ? 'bg-purple-600 border-purple-500 text-white' 
                              : 'bg-gray-800 border-gray-600 text-gray-400 hover:border-gray-500'
                          }`}
                        >
                          <FiMusic className="mx-auto mb-1" />
                          Audio
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-2">Format</label>
                      <select
                        value={selectedFormat}
                        onChange={(e) => setSelectedFormat(e.target.value)}
                        className="w-full bg-gray-900/50 border border-gray-600 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-purple-500"
                      >
                        {(audioOnly ? audioFormats : videoFormats).map(format => (
                          <option key={format} value={format}>{format.toUpperCase()}</option>
                        ))}
                      </select>
                    </div>

                    {!audioOnly && (
                      <div>
                        <label className="block text-sm font-medium mb-2">Quality</label>
                        <select
                          value={selectedQuality}
                          onChange={(e) => setSelectedQuality(e.target.value)}
                          className="w-full bg-gray-900/50 border border-gray-600 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-purple-500"
                        >
                          {qualityOptions.map(quality => (
                            <option key={quality} value={quality}>{quality}</option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Convert Button */}
                  <button
                    onClick={async () => {
                      try {
                        setIsLoading(true);
                        const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;
                        
                        const response = await fetch(`${BACKEND_URL}/api/convert`, {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                          },
                          body: JSON.stringify({
                            video_url: url,
                            output_format: selectedFormat,
                            quality: selectedQuality,
                            audio_only: audioOnly
                          })
                        });
                        
                        if (!response.ok) {
                          throw new Error(`HTTP ${response.status}`);
                        }
                        
                        const job = await response.json();
                        
                        // Show success message
                        setError('');
                        alert(`Conversion job created! Job ID: ${job.id}\n\nNote: This is a demo - actual video processing would happen in the background.`);
                        
                      } catch (err) {
                        console.error('Conversion error:', err);
                        setError('Failed to start conversion. Please try again.');
                      } finally {
                        setIsLoading(false);
                      }
                    }}
                    disabled={isProcessing || isLoading}
                    className="w-full py-3 bg-gradient-to-r from-purple-500 to-pink-500 rounded-xl font-semibold hover:shadow-lg transition-all duration-200 disabled:opacity-50"
                  >
                    {isProcessing ? (
                      <span className="flex items-center justify-center">
                        <FiLoader className="animate-spin mr-2" />
                        Converting... {progress}%
                      </span>
                    ) : isLoading ? (
                      <span className="flex items-center justify-center">
                        <FiLoader className="animate-spin mr-2" />
                        Creating Job...
                      </span>
                    ) : (
                      `Convert to ${audioOnly ? selectedFormat.toUpperCase() : `${selectedFormat.toUpperCase()} (${selectedQuality})`}`
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Processing Progress */}
        <AnimatePresence>
          {isProcessing && (
            <motion.div 
              className="bg-gray-800/50 backdrop-blur-sm rounded-2xl p-6 border border-gray-700"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <div className="text-center">
                <div className="w-16 h-16 mx-auto mb-4 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full flex items-center justify-center">
                  <FiLoader className="text-2xl animate-spin" />
                </div>
                <h3 className="text-lg font-semibold mb-2">Processing Video...</h3>
                <div className="w-full bg-gray-700 rounded-full h-2 mb-2">
                  <div 
                    className="bg-gradient-to-r from-purple-500 to-pink-500 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="text-gray-400">{progress}% complete</p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Download Ready */}
        <AnimatePresence>
          {downloadReady && (
            <motion.div 
              className="bg-green-900/20 backdrop-blur-sm rounded-2xl p-6 border border-green-700"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
            >
              <div className="text-center">
                <div className="w-16 h-16 mx-auto mb-4 bg-green-600 rounded-full flex items-center justify-center">
                  <FiCheck className="text-2xl" />
                </div>
                <h3 className="text-lg font-semibold mb-4">Conversion Complete!</h3>
                <button
                  onClick={downloadFile}
                  className="px-8 py-3 bg-green-600 hover:bg-green-700 rounded-xl font-semibold transition-colors"
                >
                  <FiDownload className="inline mr-2" />
                  Download File
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error Display */}
        <AnimatePresence>
          {error && (
            <motion.div 
              className="bg-red-900/20 backdrop-blur-sm rounded-2xl p-6 border border-red-700"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center">
                  <FiX className="text-red-400 text-xl mr-3" />
                  <p className="text-red-200">{error}</p>
                </div>
                <button
                  onClick={() => setError('')}
                  className="text-red-400 hover:text-red-200"
                >
                  <FiX />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Features Info */}
        <motion.div 
          className="bg-gray-800/30 backdrop-blur-sm rounded-2xl p-6 border border-gray-700/50"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
        >
          <h3 className="text-lg font-semibold mb-4 text-center">✨ Features</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm text-gray-300">
            <div className="text-center">
              <div className="w-8 h-8 mx-auto mb-2 bg-purple-600 rounded-full flex items-center justify-center">
                🔒
              </div>
              <p className="font-medium">100% Private</p>
              <p className="text-xs">All processing happens in your browser</p>
            </div>
            <div className="text-center">
              <div className="w-8 h-8 mx-auto mb-2 bg-purple-600 rounded-full flex items-center justify-center">
                ⚡
              </div>
              <p className="font-medium">Blazing Fast</p>
              <p className="text-xs">Client-side conversion with FFmpeg</p>
            </div>
            <div className="text-center">
              <div className="w-8 h-8 mx-auto mb-2 bg-purple-600 rounded-full flex items-center justify-center">
                📱
              </div>
              <p className="font-medium">Works Offline</p>
              <p className="text-xs">Progressive Web App technology</p>
            </div>
          </div>
        </motion.div>
      </div>
    </div>
  );
};

export default App;
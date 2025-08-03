from fastapi import FastAPI, APIRouter, HTTPException
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
import uuid
from datetime import datetime
import aiohttp
import json

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

# MongoDB connection
mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

# Create the main app without a prefix
app = FastAPI(title="Video Converter PWA API")

# Create a router with the /api prefix
api_router = APIRouter(prefix="/api")

# Models
class VideoInfo(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    url: str
    title: Optional[str] = None
    duration: Optional[str] = None
    thumbnail: Optional[str] = None
    formats: List[str] = []
    qualities: List[str] = []
    size: Optional[str] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class VideoInfoRequest(BaseModel):
    url: str

class ConversionJob(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    video_url: str
    output_format: str
    quality: Optional[str] = None
    audio_only: bool = False
    status: str = "pending"  # pending, processing, completed, failed
    progress: int = 0
    download_url: Optional[str] = None
    timestamp: datetime = Field(default_factory=datetime.utcnow)

class ConversionRequest(BaseModel):
    video_url: str
    output_format: str = "mp4"
    quality: str = "720p"
    audio_only: bool = False

# Basic health check
@api_router.get("/")
async def root():
    return {"message": "Video Converter PWA API", "status": "active"}

# Extract video information (mock implementation)
@api_router.post("/extract-info", response_model=VideoInfo)
async def extract_video_info(request: VideoInfoRequest):
    """
    Extract video information from URL.
    In production, this would integrate with yt-dlp or similar tools.
    """
    try:
        # Mock implementation - replace with actual video info extraction
        # This is where you'd integrate with yt-dlp, invidious API, etc.
        
        video_info = VideoInfo(
            url=request.url,
            title="Sample Video Title",
            duration="3:45",
            thumbnail="data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIwIiBoZWlnaHQ9IjE4MCIgdmlld0JveD0iMCAwIDMyMCAxODAiIGZpbGw9Im5vbmUiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+CjxyZWN0IHdpZHRoPSIzMjAiIGhlaWdodD0iMTgwIiBmaWxsPSIjMUExQTFBIi8+Cjx0ZXh0IHg9IjE2MCIgeT0iOTAiIGZvbnQtZmFtaWx5PSJBcmlhbCIgZm9udC1zaXplPSIxNiIgZmlsbD0iIzY2NjY2NiIgdGV4dC1hbmNob3I9Im1pZGRsZSI+VmlkZW8gVGh1bWJuYWlsPC90ZXh0Pgo8L3N2Zz4K",
            formats=["mp4", "webm"],
            qualities=["720p", "1080p"],
            size="45 MB"
        )
        
        # Store in database for tracking
        await db.video_info.insert_one(video_info.dict())
        
        return video_info
        
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to extract video info: {str(e)}")

# Start conversion job
@api_router.post("/convert", response_model=ConversionJob)
async def start_conversion(request: ConversionRequest):
    """
    Start a video conversion job.
    In production, this would queue the job for processing.
    """
    try:
        conversion_job = ConversionJob(
            video_url=request.video_url,
            output_format=request.output_format,
            quality=request.quality,
            audio_only=request.audio_only,
            status="pending"
        )
        
        # Store in database
        await db.conversion_jobs.insert_one(conversion_job.dict())
        
        return conversion_job
        
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Failed to start conversion: {str(e)}")

# Get conversion job status
@api_router.get("/conversion/{job_id}", response_model=ConversionJob)
async def get_conversion_status(job_id: str):
    """
    Get the status of a conversion job.
    """
    job = await db.conversion_jobs.find_one({"id": job_id})
    if not job:
        raise HTTPException(status_code=404, detail="Conversion job not found")
    
    return ConversionJob(**job)

# List recent video info requests
@api_router.get("/recent-videos", response_model=List[VideoInfo])
async def get_recent_videos(limit: int = 10):
    """
    Get recently processed video information.
    """
    videos = await db.video_info.find().sort("timestamp", -1).limit(limit).to_list(limit)
    return [VideoInfo(**video) for video in videos]

# List conversion jobs
@api_router.get("/conversions", response_model=List[ConversionJob])
async def get_conversions(limit: int = 10, status: Optional[str] = None):
    """
    Get conversion jobs with optional status filter.
    """
    filter_query = {}
    if status:
        filter_query["status"] = status
    
    jobs = await db.conversion_jobs.find(filter_query).sort("timestamp", -1).limit(limit).to_list(limit)
    return [ConversionJob(**job) for job in jobs]

# Delete conversion job
@api_router.delete("/conversion/{job_id}")
async def delete_conversion(job_id: str):
    """
    Delete a conversion job and associated files.
    """
    result = await db.conversion_jobs.delete_one({"id": job_id})
    if result.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Conversion job not found")
    
    return {"message": "Conversion job deleted successfully"}

# Get supported formats
@api_router.get("/formats")
async def get_supported_formats():
    """
    Get list of supported video and audio formats.
    """
    return {
        "video_formats": ["mp4", "webm", "avi", "mkv"],
        "audio_formats": ["mp3", "aac", "wav", "ogg", "flac"],
        "video_qualities": ["144p", "240p", "360p", "480p", "720p", "1080p", "1440p", "2160p"],
        "audio_bitrates": ["64k", "128k", "192k", "256k", "320k"]
    }

# Health check endpoint
@api_router.get("/health")
async def health_check():
    """
    Health check endpoint for monitoring.
    """
    try:
        # Test database connection
        await db.list_collection_names()
        
        return {
            "status": "healthy",
            "timestamp": datetime.utcnow(),
            "database": "connected",
            "version": "1.0.0"
        }
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Service unhealthy: {str(e)}")

# Include the router in the main app
app.include_router(api_router)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)

@app.on_event("startup")
async def startup_event():
    logger.info("Video Converter PWA API starting up...")

@app.on_event("shutdown")
async def shutdown_event():
    logger.info("Video Converter PWA API shutting down...")
    client.close()
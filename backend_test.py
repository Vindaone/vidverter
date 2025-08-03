#!/usr/bin/env python3
"""
Backend API Testing Script for Video Converter PWA
Tests all FastAPI endpoints systematically
"""

import requests
import json
import time
import sys
from datetime import datetime

# Get backend URL from frontend .env file
def get_backend_url():
    try:
        with open('/app/frontend/.env', 'r') as f:
            for line in f:
                if line.startswith('REACT_APP_BACKEND_URL='):
                    base_url = line.split('=', 1)[1].strip()
                    return f"{base_url}/api"
        return None
    except Exception as e:
        print(f"Error reading frontend .env: {e}")
        return None

BACKEND_URL = get_backend_url()
if not BACKEND_URL:
    print("ERROR: Could not get REACT_APP_BACKEND_URL from frontend/.env")
    sys.exit(1)

print(f"Testing backend at: {BACKEND_URL}")

class BackendTester:
    def __init__(self, base_url):
        self.base_url = base_url
        self.session = requests.Session()
        self.test_results = []
        
    def log_test(self, test_name, success, details=""):
        result = {
            "test": test_name,
            "success": success,
            "details": details,
            "timestamp": datetime.now().isoformat()
        }
        self.test_results.append(result)
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"{status}: {test_name}")
        if details:
            print(f"   Details: {details}")
        print()

    def test_basic_connectivity(self):
        """Test basic server connectivity and root endpoint"""
        try:
            response = self.session.get(f"{self.base_url}/", timeout=10)
            if response.status_code == 200:
                data = response.json()
                if "message" in data and "Video Converter PWA API" in data["message"]:
                    self.log_test("Basic Server Connectivity", True, f"Status: {response.status_code}, Message: {data['message']}")
                    return True
                else:
                    self.log_test("Basic Server Connectivity", False, f"Unexpected response format: {data}")
                    return False
            else:
                self.log_test("Basic Server Connectivity", False, f"HTTP {response.status_code}: {response.text}")
                return False
        except Exception as e:
            self.log_test("Basic Server Connectivity", False, f"Connection error: {str(e)}")
            return False

    def test_health_endpoint(self):
        """Test health check endpoint and database connectivity"""
        try:
            response = self.session.get(f"{self.base_url}/health", timeout=10)
            if response.status_code == 200:
                data = response.json()
                if data.get("status") == "healthy" and data.get("database") == "connected":
                    self.log_test("Health Check & Database", True, f"Status: {data['status']}, DB: {data['database']}")
                    return True
                else:
                    self.log_test("Health Check & Database", False, f"Unhealthy status: {data}")
                    return False
            else:
                self.log_test("Health Check & Database", False, f"HTTP {response.status_code}: {response.text}")
                return False
        except Exception as e:
            self.log_test("Health Check & Database", False, f"Error: {str(e)}")
            return False

    def test_cors_headers(self):
        """Test CORS headers are properly configured"""
        try:
            response = self.session.options(f"{self.base_url}/", timeout=10)
            cors_headers = {
                'Access-Control-Allow-Origin': response.headers.get('Access-Control-Allow-Origin'),
                'Access-Control-Allow-Methods': response.headers.get('Access-Control-Allow-Methods'),
                'Access-Control-Allow-Headers': response.headers.get('Access-Control-Allow-Headers')
            }
            
            if cors_headers['Access-Control-Allow-Origin']:
                self.log_test("CORS Configuration", True, f"CORS headers present: {cors_headers}")
                return True
            else:
                self.log_test("CORS Configuration", False, f"Missing CORS headers: {cors_headers}")
                return False
        except Exception as e:
            self.log_test("CORS Configuration", False, f"Error: {str(e)}")
            return False

    def test_video_info_extraction(self):
        """Test video info extraction endpoint"""
        try:
            test_url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            payload = {"url": test_url}
            
            response = self.session.post(
                f"{self.base_url}/extract-info", 
                json=payload,
                timeout=15
            )
            
            if response.status_code == 200:
                data = response.json()
                required_fields = ["id", "url", "title", "duration", "formats", "qualities"]
                missing_fields = [field for field in required_fields if field not in data]
                
                if not missing_fields and data["url"] == test_url:
                    self.log_test("Video Info Extraction", True, f"Extracted info: Title='{data['title']}', Duration={data['duration']}, Formats={data['formats']}")
                    return data["id"]  # Return ID for further testing
                else:
                    self.log_test("Video Info Extraction", False, f"Missing fields: {missing_fields}, Response: {data}")
                    return None
            else:
                self.log_test("Video Info Extraction", False, f"HTTP {response.status_code}: {response.text}")
                return None
        except Exception as e:
            self.log_test("Video Info Extraction", False, f"Error: {str(e)}")
            return None

    def test_video_info_storage(self):
        """Test if video info is properly stored in database"""
        try:
            response = self.session.get(f"{self.base_url}/recent-videos?limit=5", timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if isinstance(data, list):
                    self.log_test("Video Info Storage", True, f"Retrieved {len(data)} recent videos from database")
                    return True
                else:
                    self.log_test("Video Info Storage", False, f"Unexpected response format: {data}")
                    return False
            else:
                self.log_test("Video Info Storage", False, f"HTTP {response.status_code}: {response.text}")
                return False
        except Exception as e:
            self.log_test("Video Info Storage", False, f"Error: {str(e)}")
            return False

    def test_conversion_job_creation(self):
        """Test conversion job creation"""
        try:
            test_url = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"
            payload = {
                "video_url": test_url,
                "output_format": "mp4",
                "quality": "720p",
                "audio_only": False
            }
            
            response = self.session.post(
                f"{self.base_url}/convert",
                json=payload,
                timeout=15
            )
            
            if response.status_code == 200:
                data = response.json()
                required_fields = ["id", "video_url", "output_format", "quality", "status"]
                missing_fields = [field for field in required_fields if field not in data]
                
                if not missing_fields and data["status"] == "pending":
                    self.log_test("Conversion Job Creation", True, f"Job created: ID={data['id']}, Format={data['output_format']}, Status={data['status']}")
                    return data["id"]  # Return job ID for status testing
                else:
                    self.log_test("Conversion Job Creation", False, f"Missing fields: {missing_fields}, Response: {data}")
                    return None
            else:
                self.log_test("Conversion Job Creation", False, f"HTTP {response.status_code}: {response.text}")
                return None
        except Exception as e:
            self.log_test("Conversion Job Creation", False, f"Error: {str(e)}")
            return None

    def test_conversion_job_status(self, job_id):
        """Test conversion job status retrieval"""
        if not job_id:
            self.log_test("Conversion Job Status", False, "No job ID provided")
            return False
            
        try:
            response = self.session.get(f"{self.base_url}/conversion/{job_id}", timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get("id") == job_id and "status" in data:
                    self.log_test("Conversion Job Status", True, f"Job status: {data['status']}, Progress: {data.get('progress', 0)}%")
                    return True
                else:
                    self.log_test("Conversion Job Status", False, f"Invalid job data: {data}")
                    return False
            elif response.status_code == 404:
                self.log_test("Conversion Job Status", False, f"Job not found: {job_id}")
                return False
            else:
                self.log_test("Conversion Job Status", False, f"HTTP {response.status_code}: {response.text}")
                return False
        except Exception as e:
            self.log_test("Conversion Job Status", False, f"Error: {str(e)}")
            return False

    def test_conversion_jobs_listing(self):
        """Test listing conversion jobs"""
        try:
            response = self.session.get(f"{self.base_url}/conversions?limit=5", timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if isinstance(data, list):
                    self.log_test("Conversion Jobs Listing", True, f"Retrieved {len(data)} conversion jobs")
                    return True
                else:
                    self.log_test("Conversion Jobs Listing", False, f"Unexpected response format: {data}")
                    return False
            else:
                self.log_test("Conversion Jobs Listing", False, f"HTTP {response.status_code}: {response.text}")
                return False
        except Exception as e:
            self.log_test("Conversion Jobs Listing", False, f"Error: {str(e)}")
            return False

    def test_supported_formats(self):
        """Test supported formats endpoint"""
        try:
            response = self.session.get(f"{self.base_url}/formats", timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                required_keys = ["video_formats", "audio_formats", "video_qualities", "audio_bitrates"]
                missing_keys = [key for key in required_keys if key not in data]
                
                if not missing_keys:
                    formats_info = f"Video: {len(data['video_formats'])}, Audio: {len(data['audio_formats'])}, Qualities: {len(data['video_qualities'])}"
                    self.log_test("Supported Formats", True, formats_info)
                    return True
                else:
                    self.log_test("Supported Formats", False, f"Missing keys: {missing_keys}")
                    return False
            else:
                self.log_test("Supported Formats", False, f"HTTP {response.status_code}: {response.text}")
                return False
        except Exception as e:
            self.log_test("Supported Formats", False, f"Error: {str(e)}")
            return False

    def test_invalid_endpoints(self):
        """Test error handling for invalid endpoints"""
        try:
            # Test non-existent endpoint
            response = self.session.get(f"{self.base_url}/nonexistent", timeout=10)
            if response.status_code == 404:
                self.log_test("Error Handling (404)", True, "Properly returns 404 for invalid endpoints")
            else:
                self.log_test("Error Handling (404)", False, f"Expected 404, got {response.status_code}")
            
            # Test invalid job ID
            response = self.session.get(f"{self.base_url}/conversion/invalid-id", timeout=10)
            if response.status_code == 404:
                self.log_test("Error Handling (Invalid Job)", True, "Properly handles invalid job IDs")
                return True
            else:
                self.log_test("Error Handling (Invalid Job)", False, f"Expected 404, got {response.status_code}")
                return False
        except Exception as e:
            self.log_test("Error Handling", False, f"Error: {str(e)}")
            return False

    def run_all_tests(self):
        """Run all backend tests in sequence"""
        print("=" * 60)
        print("BACKEND API TESTING - Video Converter PWA")
        print("=" * 60)
        print()
        
        # Test 1: Basic connectivity
        if not self.test_basic_connectivity():
            print("❌ CRITICAL: Basic connectivity failed. Stopping tests.")
            return self.generate_summary()
        
        # Test 2: Health check and database
        self.test_health_endpoint()
        
        # Test 3: CORS configuration
        self.test_cors_headers()
        
        # Test 4: Video info extraction
        video_id = self.test_video_info_extraction()
        
        # Test 5: Video info storage
        self.test_video_info_storage()
        
        # Test 6: Conversion job creation
        job_id = self.test_conversion_job_creation()
        
        # Test 7: Conversion job status
        self.test_conversion_job_status(job_id)
        
        # Test 8: Conversion jobs listing
        self.test_conversion_jobs_listing()
        
        # Test 9: Supported formats
        self.test_supported_formats()
        
        # Test 10: Error handling
        self.test_invalid_endpoints()
        
        return self.generate_summary()

    def generate_summary(self):
        """Generate test summary"""
        print("=" * 60)
        print("TEST SUMMARY")
        print("=" * 60)
        
        total_tests = len(self.test_results)
        passed_tests = sum(1 for result in self.test_results if result["success"])
        failed_tests = total_tests - passed_tests
        
        print(f"Total Tests: {total_tests}")
        print(f"Passed: {passed_tests}")
        print(f"Failed: {failed_tests}")
        print(f"Success Rate: {(passed_tests/total_tests)*100:.1f}%")
        print()
        
        if failed_tests > 0:
            print("FAILED TESTS:")
            for result in self.test_results:
                if not result["success"]:
                    print(f"❌ {result['test']}: {result['details']}")
            print()
        
        return {
            "total": total_tests,
            "passed": passed_tests,
            "failed": failed_tests,
            "success_rate": (passed_tests/total_tests)*100,
            "results": self.test_results
        }

if __name__ == "__main__":
    tester = BackendTester(BACKEND_URL)
    summary = tester.run_all_tests()
    
    # Exit with error code if tests failed
    if summary["failed"] > 0:
        sys.exit(1)
    else:
        print("🎉 All tests passed!")
        sys.exit(0)
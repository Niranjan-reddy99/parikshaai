from pathlib import Path

cache_dir = Path("/Users/niranjan/Downloads/upsc-ai-strategy-engine/backend/cache")
p41 = cache_dir / "tcsion_v12_c1564cda51806e7a_p0041.json"
p42 = cache_dir / "tcsion_v12_c1564cda51806e7a_p0042.json"

if p41.exists():
    print(f"p41 contents: {p41.read_text()}")
else:
    print("p41 does not exist")
    
if p42.exists():
    print(f"p42 contents: {p42.read_text()}")
else:
    print("p42 does not exist")

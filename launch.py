"""Stable Windows launcher. Never load code from the patient data directory."""
import ctypes
from pathlib import Path
import runpy
import sys
import releases
try:
    folder,_=releases.active(Path(__file__).resolve().parent)
    sys.dont_write_bytecode=True
    sys.path.insert(0,str(folder))
    del sys.modules['releases']
    runpy.run_path(str(folder/'app.py'),run_name='__main__')
except Exception as error:
    ctypes.windll.user32.MessageBoxW(None,'Could not start the selected version. Run Manage updates.cmd to roll back. '+str(error),'MSS',16)
    raise SystemExit(1)

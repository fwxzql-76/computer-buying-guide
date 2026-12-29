"""Isolated Windows DXGI query. Only the adapter name and dedicated bytes leave this process.
API reference: https://learn.microsoft.com/windows/win32/api/dxgi/ns-dxgi-dxgi_adapter_desc
COM order: Microsoft WinSDK dxgi.h, IDXGIFactory::EnumAdapters / IDXGIAdapter::GetDesc.
"""

import ctypes as c
import json
import sys
from uuid import UUID


class Desc(c.Structure):
    _fields_ = [
        ("name", c.c_wchar * 128),
        ("vendor", c.c_uint32),
        ("device", c.c_uint32),
        ("subsystem", c.c_uint32),
        ("revision", c.c_uint32),
        ("dedicated", c.c_size_t),
        ("system", c.c_size_t),
        ("shared", c.c_size_t),
        ("adapter", c.c_uint32 * 2),
    ]


def method(obj, slot, *types):
    addr = c.cast(obj, c.POINTER(c.POINTER(c.c_void_p)))[0][slot]
    fn = c.WINFUNCTYPE(c.c_long, c.c_void_p, *types)
    return fn(addr)


def release(obj):
    method(obj, 2)(obj)


def dedicated():
    if sys.platform != "win32":
        return []
    library = c.WinDLL("dxgi.dll", winmode=0x800)  # LOAD_LIBRARY_SEARCH_SYSTEM32
    create = library.CreateDXGIFactory
    create.argtypes = [c.c_void_p, c.POINTER(c.c_void_p)]
    create.restype = c.c_long
    iid = (c.c_ubyte * 16).from_buffer_copy(UUID("7b7166ec-21c7-44ae-b21a-c9ae321ae369").bytes_le)
    factory = c.c_void_p()
    if create(iid, c.byref(factory)) != 0 or not factory.value:
        return []
    found = []
    try:
        get_adapter = method(factory, 7, c.c_uint, c.POINTER(c.c_void_p))
        for i in range(16):
            adapter = c.c_void_p()
            if get_adapter(factory, i, c.byref(adapter)) != 0 or not adapter.value:
                break
            try:
                info = Desc()
                if method(adapter, 8, c.POINTER(Desc))(adapter, c.byref(info)) == 0 and info.dedicated:
                    found.append([info.name, info.dedicated])
            finally:
                release(adapter)
    finally:
        release(factory)
    return found


if __name__ == "__main__":
    print(json.dumps(dedicated()))

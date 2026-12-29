# Read-only hardware summary, Windows PowerShell 5.1. No serial numbers or identity fields.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
function Read-RadarDeviceGroup {
    param([string]$Class, [string[]]$Fields)
    try {
        Get-CimInstance -ClassName $Class -Property $Fields -OperationTimeoutSec 5 |
            Select-Object -Property $Fields -First 16
    } catch { return }
}
$summary = [ordered]@{
    cpu = @(Read-RadarDeviceGroup 'Win32_Processor' @('Name','NumberOfCores','NumberOfLogicalProcessors'))
    gpu = @(Read-RadarDeviceGroup 'Win32_VideoController' @('Name','CurrentHorizontalResolution','CurrentVerticalResolution','CurrentRefreshRate'))
    ram = @(Read-RadarDeviceGroup 'Win32_PhysicalMemory' @('Capacity','Manufacturer','ConfiguredClockSpeed','SMBIOSMemoryType','PartNumber','FormFactor'))
    mb = @(Read-RadarDeviceGroup 'Win32_BaseBoard' @('Manufacturer','Product'))
    disk = @(Read-RadarDeviceGroup 'Win32_DiskDrive' @('Model','Size','InterfaceType'))
    chassis = @(Read-RadarDeviceGroup 'Win32_SystemEnclosure' @('ChassisTypes'))
    system = @(Read-RadarDeviceGroup 'Win32_OperatingSystem' @('Caption','OSArchitecture'))
}
$summary | ConvertTo-Json -Depth 5 -Compress

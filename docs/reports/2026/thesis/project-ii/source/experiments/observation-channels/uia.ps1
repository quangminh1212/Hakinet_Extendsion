# Do kenh quan sat qua Windows UI Automation + GetWindowText. Chi tac dong len cua so cua PID duoc truyen vao.
param(
 [int]$ProcId,[string]$Mode,[int]$N=20,[string]$OutFile='',[string]$StopFile='',[string]$Text='',[int]$MaxSec=180
)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System; using System.Text; using System.Runtime.InteropServices;
public static class W32 {
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
}
'@
$AE=[System.Windows.Automation.AutomationElement]
$TS=[System.Windows.Automation.TreeScope]
$sw=[Diagnostics.Stopwatch]::StartNew()
$base=[DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
function T { $base + $sw.Elapsed.TotalMilliseconds }
$enc=New-Object System.Text.UTF8Encoding($false)
function Emit($o){ $s=$o | ConvertTo-Json -Compress -Depth 6; if($OutFile){ [IO.File]::AppendAllText($OutFile,$s+"`n",$enc) } else { $s } }
function Get-Win {
  $c=New-Object System.Windows.Automation.PropertyCondition($AE::ProcessIdProperty,$ProcId)
  foreach($w in $AE::RootElement.FindAll($TS::Children,$c)){ if($w.Current.ClassName -eq 'Chrome_WidgetWin_1' -and $w.Current.Name){ return $w } }
  return $null
}
function Get-Edit($w){
  $c=New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty,[System.Windows.Automation.ControlType]::Edit)
  # Giao dien co the da ngon ngu (Name bi dich), nen uu tien AutomationId, roi Name tieng Anh, roi Edit dau tien.
  $edits=@($w.FindAll($TS::Descendants,$c))
  foreach($e in $edits){ if($e.Current.AutomationId -eq 'view_1012'){ return $e } }
  foreach($e in $edits){ if($e.Current.Name -match 'ddress'){ return $e } }
  if($edits.Count -gt 0){ return $edits[0] }
  return $null
}
function Get-Doc($w){
  # Document cua trang web (AutomationId RootWebArea); neu khong co thi Document dau tien ho tro ValuePattern
  $dc=New-Object System.Windows.Automation.PropertyCondition($AE::ControlTypeProperty,[System.Windows.Automation.ControlType]::Document)
  $ds=@($w.FindAll($TS::Descendants,$dc))
  foreach($d in $ds){ if($d.Current.AutomationId -eq 'RootWebArea'){ return $d } }
  if($ds.Count -gt 0){ return $ds[0] }
  return $null
}
function Get-Val($e){ ($e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)).Current.Value }
function Get-Title($w){ $sb=New-Object System.Text.StringBuilder 512; [void][W32]::GetWindowText([IntPtr]$w.Current.NativeWindowHandle,$sb,512); $sb.ToString() }
function Is-Fg($w){ [int64][W32]::GetForegroundWindow() -eq [int64]$w.Current.NativeWindowHandle }

switch($Mode){
 'ready' {
   $t0=T; $att=0
   while(((T)-$t0) -lt 20000){
     $att++
     try{ $w=Get-Win; if($w){ $e=Get-Edit $w; if($e){ $v=Get-Val $e; Emit @{mode='ready';ok=$true;ms=(T)-$t0;attempts=$att;value=$v}; exit } } }catch{}
     Start-Sleep -Milliseconds 50
   }
   Emit @{mode='ready';ok=$false;ms=(T)-$t0;attempts=$att}
 }
 'bench' {
   for($i=0;$i -lt $N;$i++){
     $r=@{i=$i;ok=$false}
     try{
       $a=T; $w=Get-Win; $e=Get-Edit $w; $v=Get-Val $e; $b=T; $v2=Get-Val $e; $c=T
       $r.ok=$true; $r.value=$v; $r.ms_full=$b-$a; $r.ms_cached=$c-$b
       $r.title=Get-Title $w; $r.fg=Is-Fg $w; $r.focus=$e.Current.HasKeyboardFocus
     }catch{ $r.err=$_.Exception.Message }
     Emit $r; Start-Sleep -Milliseconds 100
   }
 }
 'poll' {
   $w=Get-Win; $e=Get-Edit $w; $last=$null; $lat=New-Object 'System.Collections.Generic.List[double]'; $errs=0
   while(-not (Test-Path $StopFile) -and $sw.Elapsed.TotalSeconds -lt $MaxSec){
     try{
       $a=T; $v=Get-Val $e; $ti=Get-Title $w; $b=T; $lat.Add($b-$a)
       $key=$v+'|'+$ti
       if($key -ne $last){ $last=$key; Emit @{ev='change';t=$b;t_start=$a;url=$v;title=$ti;fg=(Is-Fg $w)} }
     }catch{ $errs++; try{ $w=Get-Win; $e=Get-Edit $w }catch{} }
   }
   Emit @{ev='summary';reads=$lat.Count;errs=$errs;lat=@($lat | ForEach-Object { [math]::Round($_,2) })}
 }
 'poll2' {
   # Doc dong thoi Edit (thanh dia chi) va Document (noi dung trang; ValuePattern chua URL day du cua tab dang xem)
   $w=Get-Win; $e=Get-Edit $w
   $d=Get-Doc $w
   $last=$null; $lat=New-Object 'System.Collections.Generic.List[double]'; $errs=0
   while(-not (Test-Path $StopFile) -and $sw.Elapsed.TotalSeconds -lt $MaxSec){
     try{
       $a=T; $v=Get-Val $e
       $dv=$null; try{ $dv=Get-Val $d }catch{ $d=Get-Doc $w; try{ $dv=Get-Val $d }catch{} }
       $b=T; $lat.Add($b-$a); $key=$v+'|'+$dv
       if($key -ne $last){ $last=$key; Emit @{ev='change';t=$b;url=$v;doc=$dv} }
     }catch{ $errs++; try{ $w=Get-Win; $e=Get-Edit $w }catch{} }
   }
   Emit @{ev='summary';reads=$lat.Count;errs=$errs;lat=@($lat | ForEach-Object { [math]::Round($_,2) })}
 }
 'docbench' {
   for($i=0;$i -lt $N;$i++){
     $r=@{i=$i;ok=$false}
     try{
       $a=T; $w=Get-Win
       $d=Get-Doc $w; $dv=Get-Val $d; $b=T
       $e=Get-Edit $w; $r.ok=$true; $r.doc=$dv; $r.ms_doc=$b-$a; $r.bar=Get-Val $e
     }catch{ $r.err=$_.Exception.Message }
     Emit $r; Start-Sleep -Milliseconds 100
   }
 }
 'tabs' {
   $w=Get-Win; $a=T
   $all=$w.FindAll($TS::Descendants,[System.Windows.Automation.Condition]::TrueCondition)
   $markers=$Text.Split(',',[StringSplitOptions]::RemoveEmptyEntries)
   $tabs=@(); $hits=@(); $n=0
   foreach($x in $all){
     $n++
     try{
       $ct=$x.Current.ControlType.ProgrammaticName; $nm=$x.Current.Name; $val=''
       try{ $val=(($x.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)).Current.Value) }catch{}
       if($ct -eq 'ControlType.TabItem'){ $tabs+=$nm }
       foreach($m in $markers){
         if($nm -and $nm.Contains($m)){ $hits+=@{marker=$m;type=$ct;where='name';text=$nm.Substring(0,[Math]::Min(120,$nm.Length))} }
         if($val -and $val.Contains($m)){ $hits+=@{marker=$m;type=$ct;where='value';text=$val.Substring(0,[Math]::Min(120,$val.Length))} }
       }
     }catch{}
   }
   Emit @{mode='tabs';elements=$n;ms=(T)-$a;tabs=$tabs;hits=$hits}
 }
 'setvalue' {
   $w=Get-Win; $e=Get-Edit $w
   ($e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)).SetValue($Text)
   Start-Sleep -Milliseconds 300
   Emit @{mode='setvalue';value=(Get-Val $e);focus=$e.Current.HasKeyboardFocus}
 }
 'typekeys' {
   $w=Get-Win; $e=Get-Edit $w; $e.SetFocus(); Start-Sleep -Milliseconds 400
   $fg=[W32]::GetForegroundWindow(); $p2=[uint32]0; [void][W32]::GetWindowThreadProcessId($fg,[ref]$p2)
   if($p2 -eq $ProcId){ [System.Windows.Forms.SendKeys]::SendWait($Text); Start-Sleep -Milliseconds 400; Emit @{mode='typekeys';sent=$true;value=(Get-Val $e);focus=$e.Current.HasKeyboardFocus} }
   else { Emit @{mode='typekeys';sent=$false;fgpid=$p2} }
 }
}

// Detecto YARA rules: static indicators only. Files are scanned, never executed.

rule PDF_JavaScript
{
    meta:
        description = "PDF contains JavaScript"
        severity = "high"
    strings:
        $js1 = "/JavaScript"
        $js2 = /\/JS\s*[\(<\[]/
    condition:
        uint32(0) == 0x46445025 and any of them
}

rule PDF_AutoAction_Launch
{
    meta:
        description = "PDF has an automatic action or launches external programs"
        severity = "high"
    strings:
        $a1 = "/OpenAction"
        $a2 = "/Launch"
        $a3 = "/AA"
    condition:
        uint32(0) == 0x46445025 and ($a2 or ($a1 and $a3))
}

rule PDF_Embedded_File
{
    meta:
        description = "PDF embeds another file"
        severity = "medium"
    strings:
        $e1 = "/EmbeddedFile"
    condition:
        uint32(0) == 0x46445025 and $e1
}

rule Office_VBA_AutoExec
{
    meta:
        description = "VBA macro with auto-execute entry point"
        severity = "high"
    strings:
        $v1 = "AutoOpen" nocase
        $v2 = "Document_Open" nocase
        $v3 = "Workbook_Open" nocase
        $v4 = "AutoExec" nocase
    condition:
        any of them
}

rule Suspicious_Script_Downloader
{
    meta:
        description = "Script downloader / execution strings"
        severity = "high"
    strings:
        $p1 = "powershell" nocase
        $p2 = "-EncodedCommand" nocase
        $p3 = "DownloadString" nocase
        $p4 = "WScript.Shell" nocase
        $p5 = "mshta" nocase
        $p6 = "certutil -urlcache" nocase
        $p7 = "Invoke-WebRequest" nocase
    condition:
        2 of them
}

rule HTML_Credential_Form_Attachment
{
    meta:
        description = "HTML file with a password form (common phishing attachment)"
        severity = "high"
    strings:
        $h = "<html" nocase
        $p = /type=["']?password/ nocase
    condition:
        $h and $p
}

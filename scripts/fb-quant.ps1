param(
  [Parameter(Mandatory=$true)][string]$Src,
  [Parameter(Mandatory=$true)][string]$Dst,
  [int]$MaxColors = 256
)

$code = @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class FBQuant {
  class Box { public List<int> idx = new List<int>(); }

  public static void Quantize(string src, string dst, int maxColors) {
    using(Bitmap bmp = new Bitmap(src)) {
      int w = bmp.Width, h = bmp.Height;
      BitmapData data = bmp.LockBits(new Rectangle(0,0,w,h), ImageLockMode.ReadWrite, PixelFormat.Format32bppArgb);
      int n = w*h;
      byte[] buf = new byte[n*4];
      Marshal.Copy(data.Scan0, buf, 0, buf.Length);

      var seen = new Dictionary<uint,int>();
      var uniq = new List<int[]>();
      for(int i=0;i<n;i++){
        int p=i*4;
        int b=buf[p], g=buf[p+1], r=buf[p+2], a=buf[p+3];
        uint key=(uint)((a<<24)|(r<<16)|(g<<8)|b);
        if(!seen.ContainsKey(key)){ seen[key]=1; uniq.Add(new int[]{r,g,b,a}); }
      }

      var pal = new List<int[]>();
      pal.Add(new int[]{0,0,0,0});
      var opaque = new List<int[]>();
      foreach(var c in uniq){ if(c[3]>10) opaque.Add(c); }

      var root = new Box();
      for(int i=0;i<opaque.Count;i++) root.idx.Add(i);
      var boxes = new List<Box>();
      if(opaque.Count>0) boxes.Add(root);

      while(boxes.Count < maxColors){
        Box target=null; int best=-1, tCh=0;
        foreach(var bx in boxes){
          if(bx.idx.Count<2) continue;
          int mn0=255,mn1=255,mn2=255,mn3=255, mx0=0,mx1=0,mx2=0,mx3=0;
          foreach(var ii in bx.idx){
            var c=opaque[ii];
            if(c[0]<mn0)mn0=c[0]; if(c[0]>mx0)mx0=c[0];
            if(c[1]<mn1)mn1=c[1]; if(c[1]>mx1)mx1=c[1];
            if(c[2]<mn2)mn2=c[2]; if(c[2]>mx2)mx2=c[2];
            if(c[3]<mn3)mn3=c[3]; if(c[3]>mx3)mx3=c[3];
          }
          int r0=mx0-mn0, r1=mx1-mn1, r2=mx2-mn2, r3=(mx3-mn3)*3/4;
          int bestCh=0, bestRng=r0;
          if(r1>bestRng){bestRng=r1;bestCh=1;}
          if(r2>bestRng){bestRng=r2;bestCh=2;}
          if(r3>bestRng){bestRng=r3;bestCh=3;}
          if(bestRng>best){ best=bestRng; target=bx; tCh=bestCh; }
        }
        if(target==null) break;
        int ch=tCh;
        target.idx.Sort((x,y)=>opaque[x][ch].CompareTo(opaque[y][ch]));
        int half=target.idx.Count/2;
        var b1=new Box(); var b2=new Box();
        for(int i=0;i<target.idx.Count;i++){
          if(i<half) b1.idx.Add(target.idx[i]); else b2.idx.Add(target.idx[i]);
        }
        boxes.Remove(target); boxes.Add(b1); boxes.Add(b2);
      }

      foreach(var bx in boxes){
        long r=0,g=0,b=0,a=0; int c=bx.idx.Count;
        foreach(var ii in bx.idx){ var cc=opaque[ii]; r+=cc[0]; g+=cc[1]; b+=cc[2]; a+=cc[3]; }
        pal.Add(new int[]{(int)(r/c),(int)(g/c),(int)(b/c),(int)(a/c)});
      }

      var PR=new int[pal.Count]; var PG=new int[pal.Count]; var PB=new int[pal.Count]; var PA=new int[pal.Count];
      for(int i=0;i<pal.Count;i++){ PR[i]=pal[i][0]; PG[i]=pal[i][1]; PB[i]=pal[i][2]; PA[i]=pal[i][3]; }

      for(int i=0;i<n;i++){
        int p=i*4;
        int R=buf[p+2], G=buf[p+1], B=buf[p], A=buf[p+3];
        if(A<=10){ buf[p]=0;buf[p+1]=0;buf[p+2]=0;buf[p+3]=0; continue; }
        int bestI=0, bestD=int.MaxValue;
        for(int k=0;k<pal.Count;k++){
          int dr=R-PR[k], dg=G-PG[k], db=B-PB[k], da=A-PA[k];
          int d=dr*dr+dg*dg+db*db+da*da;
          if(d<bestD){bestD=d;bestI=k;}
        }
        buf[p]=(byte)PB[bestI]; buf[p+1]=(byte)PG[bestI]; buf[p+2]=(byte)PR[bestI]; buf[p+3]=(byte)PA[bestI];
      }

      Marshal.Copy(buf,0,data.Scan0,buf.Length);
      bmp.UnlockBits(data);
      bmp.Save(dst, ImageFormat.Png);
    }
  }
}
'@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing,System.Drawing.Primitives
[FBQuant]::Quantize($Src, $Dst, $MaxColors)

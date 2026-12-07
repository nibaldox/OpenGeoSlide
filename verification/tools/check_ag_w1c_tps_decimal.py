from decimal import Decimal as D, localcontext

def f(x): return D.from_float(float(x))
with localcontext() as ctx:
 ctx.prec=100
 p=[(0.,0.,10.),(10.,0.,20.),(0.,10.,30.),(10.,10.,40.),(5.,5.,25.),(5.+3e-6,5.,25.1)]
 p=[tuple(map(f,t)) for t in p]; n=len(p); m=n+3
 def phi(x,y):
  d=(x[0]-y[0])**2+(x[1]-y[1])**2
  return D(0) if not d else d*d.ln()/2
 a=[[D(0) for _ in range(m+1)] for _ in range(m)]
 for i in range(n):
  for j in range(n): a[i][j]=phi(p[i],p[j])
  for j,v in enumerate((D(1),p[i][0],p[i][1])): a[i][n+j]=a[n+j][i]=v
  a[i][-1]=p[i][2]
 for k in range(m):
  z=max(range(k,m),key=lambda i:abs(a[i][k]));a[k],a[z]=a[z],a[k]
  for i in range(k+1,m):
   t=a[i][k]/a[k][k]
   for j in range(k,m+1): a[i][j]-=t*a[k][j]
 w=[D(0)]*m
 for i in range(m-1,-1,-1): w[i]=(a[i][-1]-sum(a[i][j]*w[j] for j in range(i+1,m)))/a[i][i]
 for q in [(2.5,2.5),(7.5,7.5),(20.,20.),(100.,100.)]:
  x=tuple(map(f,q)); v=sum(w[i]*phi(p[i],x) for i in range(n))+w[n]+w[n+1]*x[0]+w[n+2]*x[1]
  print(q,'reference',v)
 print('constraints',*[sum(w[i]*z for i,z in enumerate(c)) for c in ([D(1)]*n,[u[0] for u in p],[u[1] for u in p])])

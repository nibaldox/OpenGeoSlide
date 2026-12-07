"""Independent exact-binary rational checks for E20e F01/F02."""
from fractions import Fraction as F


def point(x, y):
    return F.from_float(x), F.from_float(y)


def orient(a, b, c):
    return (a[0]-c[0])*(b[1]-c[1])-(a[1]-c[1])*(b[0]-c[0])


def main():
    e = 2.0**-550
    a, b, c, q = (point(*v) for v in [(e, .5),(.5,-.5),(.5,.5),(.25,e)])
    outside = orient(a,b,q)
    # The triangle is counter-clockwise, so negative means strictly outside.
    assert orient(a,b,c)>0 and outside<0
    print('outside edge determinant exactly:', outside)
    a,b,c,q = (point(*v) for v in [(10.000000000000002,9.999999999999998),
        (39.99999999999993,39.99999999999995), (80.00000000000001,80.00000000000003),
        (43.333333333333314,43.33333333333332)])
    d=orient(a,b,c)
    weights=[orient(q,b,c)/d,orient(a,q,c)/d,orient(a,b,q)/d]
    assert all(w>=0 for w in weights) and sum(weights)==1
    print('F01 barycentric weights exactly:', weights)
    print('F01 linear x reference:',float(sum(w*p[0] for w,p in zip(weights,(a,b,c)))))

if __name__ == '__main__':
    main()

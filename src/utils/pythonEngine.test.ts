import test from 'node:test';
import assert from 'node:assert/strict';
import { runLocalPython } from './pythonEngine';

test('runs prime number finder with math.isqrt and list comprehension', () => {
  const code = `import math

def is_prime(n):
    if n < 2:
        return False
    for divisor in range(2, math.isqrt(n) + 1):
        if n % divisor == 0:
            return False
    return True

primes = [num for num in range(2, 31) if is_prime(num)]
print(primes)
print(len(primes))
`;
  const result = runLocalPython(code);
  assert.equal(result.exitCode, 0);
  assert.equal(result.stderr, '');
  assert.equal(
    result.stdout.trim(),
    '[2, 3, 5, 7, 11, 13, 17, 19, 23, 29]\n10',
  );
});

test('supports recursion with memoization dictionary', () => {
  const code = `memo = {0: 0, 1: 1}

def fib(n):
    if n not in memo:
        memo[n] = fib(n - 1) + fib(n - 2)
    return memo[n]

print([fib(i) for i in range(8)])
`;
  const result = runLocalPython(code);
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout.trim(), '[0, 1, 1, 2, 3, 5, 8, 13]');
});

test('reads standard input lines via input()', () => {
  const code = `name = input("Name: ")
n = int(input())
print(f"Hello {name}, squared = {n ** 2}")
`;
  const result = runLocalPython(code, 'Ada\n9');
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout.trim(), 'Name: Hello Ada, squared = 81');
});

test('formats Python f-strings with precision specifiers', () => {
  const code = `import math
print(f"pi={math.pi:.3f}")
`;
  const result = runLocalPython(code);
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout.trim(), 'pi=3.142');
});

test('supports tuple unpacking, enumerate, and slicing', () => {
  const code = `words = ["alpha", "beta", "gamma"]
a, b = 10, 20
a, b = b, a
print(a, b)
for idx, w in enumerate(words, 1):
    print(f"{idx}:{w[::-1]}")
`;
  const result = runLocalPython(code);
  assert.equal(result.exitCode, 0);
  assert.equal(result.stdout.trim(), '20 10\n1:ahpla\n2:ateb\n3:ammag');
});

test('reports SyntaxError and ZeroDivisionError with line numbers', () => {
  const badSyntax = `def broken(\n    pass`;
  const synRes = runLocalPython(badSyntax);
  assert.equal(synRes.exitCode, 1);
  assert.match(synRes.stderr, /SyntaxError/);

  const divZero = `x = 10\ny = 0\nprint(x / y)`;
  const divRes = runLocalPython(divZero);
  assert.equal(divRes.exitCode, 1);
  assert.match(divRes.stderr, /line 3/);
  assert.match(divRes.stderr, /ZeroDivisionError/);
});

test('terminates infinite loops safely with RuntimeError', () => {
  const inf = `i = 0\nwhile True:\n    i += 1`;
  const res = runLocalPython(inf);
  assert.equal(res.exitCode, 1);
  assert.match(res.stderr, /Execution timed out/);
});

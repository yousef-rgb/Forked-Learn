/** Reference fixes. TEST-ONLY: never import this from app code. */
export const BH_SOLUTIONS: string[] = [
  '# Should print: Teen\nage = 15\nif age >= 13:\n    print("Teen")\n',
  '// Should print: Welcome to Forked Learn\nconsole.log("Welcome to Forked Learn");\n',
  '# Should print: 100\nscore = 90\nbonus = 10\ntotal = score + bonus\nprint(total)\n',
  '// Should print: Total: 60\nconst price = 20\nconst qty = 3\nconsole.log("Total:", price * qty)\n',
  '# Should print even for 4 and odd for 7\nn = int(input())\nif n % 2 == 0:\n    print("even")\nelse:\n    print("odd")\n',
  '// Should print: 15\nlet sum = 0\nfor (let i = 1; i <= 5; i++) {\n  sum += i\n}\nconsole.log(sum)\n',
  '# Should print 1, 2, 3 and then stop\ni = 1\nwhile i <= 3:\n    print(i)\n    i += 1\n',
  '// average(3, 6, 9) should be 6\nfunction average(a, b, c) {\n  return (a + b + c) / 3\n}\n',
]

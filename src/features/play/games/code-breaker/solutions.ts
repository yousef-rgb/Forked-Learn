/** Reference solutions. TEST-ONLY: never import this from app code (it would ship the answers in the bundle). */
export const CB_SOLUTIONS: string[] = [
  'print("Hello, Agent")\n',
  'password = "orbit"\nprint("Password set: " + password)\n',
  'code = input()\nif code == "7391":\n    print("ACCESS GRANTED")\nelse:\n    print("ACCESS DENIED")\n',
  'level = int(input())\nif level < 3:\n    print("LOW")\nelif level <= 6:\n    print("MEDIUM")\nelse:\n    print("HIGH")\n',
  'n = int(input())\nwhile n > 0:\n    print(n)\n    n = n - 1\nprint("LAUNCH")\n',
  'n = int(input())\ntotal = 0\nfor i in range(1, n + 1):\n    if i % 2 == 0:\n        total += i\nprint(total)\n',
  'line = input()\nnumbers = [int(x) for x in line.split()]\nprint(len(numbers))\nprint(max(numbers))\n',
  'def is_strong(password):\n    return len(password) >= 8 and any(ch.isdigit() for ch in password)\n',
]

---
title: Classic Data Structures I: Stacks, Queues, Linked Lists, Heaps
part: Part II · Core Data Structures & Memory (Intermediate)
focus: ★★★ Core focus
time: 10 h
summary: Abstract data types versus implementations. Stacks (and the call stack), queues and deques (ring buffers), singly and doubly linked lists with sentinels, binary heaps with heapq, priority queues, bisect for sorted sequences, and monotonic stacks and queues.
---

An **abstract data type** (ADT) is defined by its *operations* (push and pop, enqueue and dequeue…). A **data structure** is a concrete *implementation* with particular costs. Experts pick the implementation whose costs fit the access pattern. In this module we build each structure ourselves, then learn the optimised standard-library version.

## 9.1 Stacks (LIFO)

A stack supports `push`, `pop` and `peek` at one end: **last in, first out**. A Python list is a perfect stack, because `append` and `pop()` at the end are O(1).

```python
stack = []
for token in ["a", "b", "c"]:
    stack.append(token)      # push
print(stack[-1])             # peek
while stack:
    print(stack.pop(), end=" ")   # pop: c b a
```

Stacks appear everywhere: the **call stack** (Module 4), undo history, expression evaluation, depth-first search, and backtracking.

**Classic application: balanced brackets.**

```python
def balanced(s):
    pairs = {")": "(", "]": "[", "}": "{"}
    stack = []
    for ch in s:
        if ch in "([{":
            stack.append(ch)
        elif ch in pairs:
            if not stack or stack.pop() != pairs[ch]:
                return False
    return not stack

for s in ["(a[b]{c})", "(]", "((", "{[()()]}"]:
    print(s, balanced(s))
```

**Evaluating Reverse Polish Notation** (postfix, as on HP calculators):

```python
import operator
OPS = {"+": operator.add, "-": operator.sub, "*": operator.mul, "/": operator.truediv}

def rpn(expr):
    st = []
    for tok in expr.split():
        if tok in OPS:
            b, a = st.pop(), st.pop()     # order matters for - and /
            st.append(OPS[tok](a, b))
        else:
            st.append(float(tok))
    (result,) = st                        # exactly one value must remain
    return result

print(rpn("3 4 + 2 *"), rpn("5 1 2 + 4 * + 3 -"))
```

:::quiz single
Pushing 1, 2, 3 onto a stack and then popping twice leaves which element on top?
- [x] 1
- [ ] 2
- [ ] 3
- [ ] The stack is empty
> The pops remove 3 and then 2, leaving 1.
:::

## 9.2 Queues (FIFO) and deques

A queue is **first in, first out**. Using `list.pop(0)` costs O(n), as we saw in Module 7. `collections.deque` is a **double-ended queue** with O(1) appends and pops at **both** ends.

:::deep How deque is built
CPython's deque is a **doubly linked list of fixed-size blocks**, each holding 64 pointers. Appending at either end usually writes into the current block. A new block is allocated only every 64 operations. That gives O(1) at both ends and good cache behaviour. The trade-off: indexing into the *middle*, `dq[i]`, is O(n).
:::

```python
from collections import deque
q = deque()
q.append("job1"); q.append("job2"); q.appendleft("urgent")
print(q.popleft(), q.popleft(), q)
recent = deque(maxlen=3)               # a bounded deque: a ring buffer
for i in range(6):
    recent.append(i)
print(recent)                          # only the last 3 survive
d = deque(range(6)); d.rotate(2)
print(d)
```

**A ring buffer (circular queue) from scratch** shows the classic fixed-memory design used in embedded systems and network stacks:

```python
class RingBuffer:
    def __init__(self, capacity):
        self.buf = [None] * capacity
        self.head = 0          # index of the oldest element
        self.size = 0

    def push(self, x):
        cap = len(self.buf)
        tail = (self.head + self.size) % cap
        self.buf[tail] = x
        if self.size == cap:
            self.head = (self.head + 1) % cap    # overwrite the oldest
        else:
            self.size += 1

    def pop(self):
        if self.size == 0:
            raise IndexError("empty")
        x = self.buf[self.head]
        self.buf[self.head] = None
        self.head = (self.head + 1) % len(self.buf)
        self.size -= 1
        return x

rb = RingBuffer(3)
for i in range(5):
    rb.push(i)
print([rb.pop() for _ in range(3)])
```

:::quiz single
Which operation is O(n) on a `collections.deque` of length n?
- [ ] `appendleft`
- [ ] `pop`
- [x] `dq[n // 2]` (indexing the middle)
- [ ] `popleft`
> Deques are optimised for their ends. Reaching the middle means walking blocks.
:::

:::quiz multi
Which statements about `deque(maxlen=k)` are true?
- [x] Appending to a full deque discards an element from the opposite end
- [x] It is ideal for "keep the last k items"
- [ ] It raises an exception when full
- [x] `len` never exceeds k
> A bounded deque is a ring buffer. It silently evicts from the other end.
:::

## 9.3 Linked lists

A **singly linked list** is a chain of nodes, each holding a value and a reference to the next node. Compared with a dynamic array:

| | Array (list) | Linked list |
|---|---|---|
| index `i` | O(1) | O(i) |
| insert/delete at the front | O(n) | **O(1)** |
| insert/delete after a known node | O(n) | **O(1)** |
| memory per element | 8 bytes (pointer) | a whole node object (about 56+ bytes in Python) |
| cache locality | contiguous | scattered |

In Python, linked lists are mostly a **learning tool**, plus the backbone of structures like LRU caches. Visualize the pointer surgery when we reverse a list:

```python viz
class Node:
    def __init__(self, val, nxt=None):
        self.val = val
        self.next = nxt

head = Node(1, Node(2, Node(3)))
prev, cur = None, head
while cur:
    nxt = cur.next
    cur.next = prev
    prev = cur
    cur = nxt
head = prev
print(head.val, head.next.val, head.next.next.val)
```

**Detecting a cycle in O(1) memory: Floyd's tortoise and hare.** A slow pointer moves 1 step, a fast one moves 2. If there is a cycle, they must meet.

```python
class Node:
    def __init__(self, val, nxt=None):
        self.val, self.next = val, nxt

def has_cycle(head):
    slow = fast = head
    while fast and fast.next:
        slow, fast = slow.next, fast.next.next
        if slow is fast:
            return True
    return False

nodes = [Node(i) for i in range(5)]
for a, b in zip(nodes, nodes[1:]):
    a.next = b
print(has_cycle(nodes[0]))
nodes[-1].next = nodes[2]              # create a cycle
print(has_cycle(nodes[0]))
```

**Doubly linked lists with a sentinel.** Each node has `prev` and `next` pointers. A **sentinel** (dummy) node makes the list circular, so there are no `None` special cases. Every insert and remove is exactly four pointer assignments:

```python
class DNode:
    __slots__ = ("key", "val", "prev", "next")
    def __init__(self, key=None, val=None):
        self.key, self.val, self.prev, self.next = key, val, self, self

class DList:
    def __init__(self):
        self.root = DNode()                  # sentinel: root.next = first, root.prev = last
        self.n = 0
    def insert_after(self, node, new):
        new.prev, new.next = node, node.next
        node.next.prev = new
        node.next = new
        self.n += 1
    def remove(self, node):
        node.prev.next = node.next
        node.next.prev = node.prev
        self.n -= 1
    def push_front(self, new):
        self.insert_after(self.root, new)
    def pop_back(self):
        last = self.root.prev
        self.remove(last)
        return last
    def __iter__(self):
        cur = self.root.next
        while cur is not self.root:
            yield cur.key
            cur = cur.next

dl = DList()
for k in "abc":
    dl.push_front(DNode(k))
print(list(dl), dl.pop_back().key, list(dl))
```

:::quiz single
Why do we use a sentinel node in a doubly linked list?
- [ ] To store the list length
- [x] To eliminate special cases for empty lists and the ends, so every insert/remove is the same few pointer updates
- [ ] To make the list faster than an array for indexing
- [ ] To prevent garbage collection
> With a circular sentinel, the first node's `prev` and the last node's `next` are the sentinel, never None.
:::

:::quiz multi
Floyd's cycle detection…
- [x] uses O(1) extra memory
- [x] runs in O(n) time
- [ ] requires marking visited nodes
- [x] relies on the fast pointer gaining one step per iteration inside the cycle
> Once both pointers are in the cycle, the gap shrinks by 1 each step, so they meet within one cycle length. No visited set is needed.
:::

## 9.4 Binary heaps and priority queues

A **binary min-heap** is a complete binary tree stored in an **array**, where every parent ≤ its children. Index arithmetic replaces pointers:

- parent(i) = (i − 1) // 2
- children(i) = 2i + 1 and 2i + 2

```text
            1                    array: [1, 3, 2, 7, 4, 5]
          /   \                  index:  0  1  2  3  4  5
         3     2
        / \   /
       7   4 5
```

| Operation | Cost | How |
|---|---|---|
| peek min | O(1) | `heap[0]` |
| push | O(log n) | append at the end, **sift up** |
| pop min | O(log n) | move the last element to the root, **sift down** |
| heapify a list | **O(n)** | sift down from the last parent backwards |

Let's implement it once to understand it, then use `heapq`:

```python
class MinHeap:
    def __init__(self):
        self.a = []
    def push(self, x):
        a = self.a
        a.append(x)
        i = len(a) - 1
        while i > 0:
            p = (i - 1) // 2
            if a[p] <= a[i]:
                break
            a[p], a[i] = a[i], a[p]
            i = p
    def pop(self):
        a = self.a
        top, last = a[0], a.pop()
        if a:
            a[0] = last
            i, n = 0, len(a)
            while True:
                l, r, m = 2 * i + 1, 2 * i + 2, i
                if l < n and a[l] < a[m]: m = l
                if r < n and a[r] < a[m]: m = r
                if m == i: break
                a[i], a[m] = a[m], a[i]
                i = m
        return top

h = MinHeap()
for x in [5, 3, 8, 1, 9, 2]:
    h.push(x)
print([h.pop() for _ in range(6)])
```

The standard library's `heapq` works on plain lists:

```python
import heapq
data = [5, 3, 8, 1, 9, 2]
heapq.heapify(data)                    # O(n), in place
heapq.heappush(data, 0)
print(heapq.heappop(data), data[0])
print(heapq.nsmallest(3, [7, 1, 9, 4, 2]), heapq.nlargest(2, "zebra"))
# A priority queue of tasks: (priority, counter, item). The counter breaks ties and
# avoids comparing items that may not be comparable.
import itertools
pq, counter = [], itertools.count()
for prio, task in [(2, "write"), (1, "read"), (2, "review"), (0, "fix bug")]:
    heapq.heappush(pq, (prio, next(counter), task))
print([heapq.heappop(pq)[2] for _ in range(len(pq))])
# Max-heap trick: push negated keys
mx = []
for x in [3, 10, 7]:
    heapq.heappush(mx, -x)
print(-mx[0])
```

:::deep Why heapify is O(n), not O(n log n)
Sifting down from node i costs O(height of i). Half the nodes are leaves (cost 0), a quarter have height 1, and so on. Σ n/2^(h+1)·h = O(n). Building with n pushes would cost O(n log n).
:::

:::quiz single
In an array-based heap, where are the children of index 4?
- [ ] 5 and 6
- [x] 9 and 10
- [ ] 8 and 9
- [ ] 2 and 3
> The children are 2i+1 and 2i+2, which for i = 4 gives 9 and 10.
:::

:::quiz multi
Which statements about `heapq` are true?
- [x] It implements a min-heap
- [x] `heapq.heapify` runs in O(n)
- [ ] `heap` is fully sorted after `heapify`
- [x] Pushing `(priority, counter, item)` tuples avoids comparing items when priorities tie
> A heap only guarantees `heap[0]` is the minimum, not full order. Tuples compare element by element, so a unique counter decides ties before the items are reached.
:::

## 9.5 bisect: searching sorted sequences

`bisect` does binary search on a **sorted** list in O(log n):

```python
import bisect
grades = [60, 70, 80, 90]
letters = "FDCBA"
def grade(score):
    return letters[bisect.bisect_right(grades, score)]
print([grade(s) for s in [55, 60, 75, 89, 90, 100]])

xs = [1, 3, 3, 3, 7]
print(bisect.bisect_left(xs, 3), bisect.bisect_right(xs, 3))   # 1 and 4
print(bisect.bisect_right(xs, 3) - bisect.bisect_left(xs, 3), "copies of 3")
bisect.insort(xs, 5)          # keeps the list sorted: O(log n) search + O(n) shift
print(xs)
```

Write binary search yourself at least once. It is famously easy to get off by one:

```python
def lower_bound(a, x):
    """First index i with a[i] >= x (len(a) if none)."""
    lo, hi = 0, len(a)          # invariant: answer is in [lo, hi]
    while lo < hi:
        mid = (lo + hi) // 2
        if a[mid] < x:
            lo = mid + 1        # answer is right of mid
        else:
            hi = mid            # mid might be the answer
    return lo

a = [1, 3, 3, 3, 7]
print([lower_bound(a, x) for x in [0, 1, 3, 4, 7, 8]])
```

:::quiz single
For `xs = [1, 2, 2, 2, 5]`, what is `bisect.bisect_left(xs, 2)`?
- [x] 1
- [ ] 2
- [ ] 3
- [ ] 4
> `bisect_left` returns the first position where 2 could be inserted while keeping the order, i.e. before the existing 2s.
:::

## 9.6 Monotonic stacks and queues

A **monotonic stack** keeps its elements in increasing (or decreasing) order, popping anything that violates the order. It answers "next greater element" for every position in **O(n)** total, because each element is pushed and popped at most once.

```python
def next_greater(nums):
    res = [-1] * len(nums)
    stack = []                       # indices with a decreasing value
    for i, x in enumerate(nums):
        while stack and nums[stack[-1]] < x:
            res[stack.pop()] = x     # x is the next greater element for that index
        stack.append(i)
    return res

print(next_greater([2, 1, 2, 4, 3]))
```

**Sliding-window maximum** in O(n) with a monotonic deque (used for signal processing, rolling statistics, and the max-filter in image processing):

```python
from collections import deque
def window_max(nums, k):
    dq, out = deque(), []           # indices; values are decreasing from front to back
    for i, x in enumerate(nums):
        while dq and nums[dq[-1]] <= x:
            dq.pop()                # smaller values can never be a max again
        dq.append(i)
        if dq[0] <= i - k:
            dq.popleft()            # the front left the window
        if i >= k - 1:
            out.append(nums[dq[0]])
    return out

print(window_max([1, 3, -1, -3, 5, 3, 6, 7], 3))
```

:::quiz single
Why is the monotonic-stack "next greater element" algorithm O(n) despite its nested `while`?
- [ ] The inner loop runs at most once per iteration
- [x] Each index is pushed once and popped at most once, so the total work over all iterations is O(n)
- [ ] Python optimises nested loops
- [ ] It isn't O(n); it is O(n²)
> This is amortised analysis again: count the total pushes and pops, not the per-iteration worst case.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Queue with two stacks
Implement `Queue` with `enqueue(x)`, `dequeue()` (raises `IndexError` when empty) and `__len__`, using **two Python lists as stacks**, with only `append` and `pop()` at the end. Each operation must be amortised O(1).
```python starter
class Queue:
    def __init__(self):
        self.items = []
    def enqueue(self, x):
        self.items.append(x)
    def dequeue(self):
        return self.items.pop(0)
    def __len__(self):
        return len(self.items)
```
```python solution
class Queue:
    def __init__(self):
        self._in, self._out = [], []
    def enqueue(self, x):
        self._in.append(x)
    def dequeue(self):
        if not self._out:
            while self._in:
                self._out.append(self._in.pop())
        if not self._out:
            raise IndexError("dequeue from empty queue")
        return self._out.pop()
    def __len__(self):
        return len(self._in) + len(self._out)
```
```python tests
q = Queue()
for i in range(5): q.enqueue(i)
assert [q.dequeue(), q.dequeue()] == [0, 1]
q.enqueue(5)
assert [q.dequeue() for _ in range(4)] == [2, 3, 4, 5]
assert len(q) == 0
assert "pop(0)" not in __SOURCE__, "use two stacks, not list.pop(0)"
try:
    q.dequeue(); assert False, "empty dequeue must raise IndexError"
except IndexError:
    pass
```
:::

:::exercise k smallest with a heap
Write `k_smallest(iterable, k)`. It returns the k smallest items in ascending order, using a **bounded max-heap** of size k (negate the values with `heapq`), so memory is O(k). It must work on a generator.
```python starter
def k_smallest(iterable, k):
    return sorted(iterable)[:k]
```
```python solution
import heapq

def k_smallest(iterable, k):
    if k <= 0:
        return []
    heap = []
    for x in iterable:
        if len(heap) < k:
            heapq.heappush(heap, -x)
        elif -heap[0] > x:
            heapq.heapreplace(heap, -x)
    return sorted(-v for v in heap)
```
```python tests
assert k_smallest([5, 1, 9, 3, 7, 2], 3) == [1, 2, 3]
assert k_smallest((x * 7919 % 1000 for x in range(10_000)), 4) == [0, 0, 0, 0]
assert k_smallest([4, 2], 5) == [2, 4]
assert k_smallest([1, 2, 3], 0) == []
assert "sorted(iterable)" not in __SOURCE__, "don't sort the whole input"
```
:::

## Module project: an LRU cache from a dict and a doubly linked list

**Goal.** Implement `LRUCache(capacity)` with `get(key)` and `put(key, value)`, both **O(1)**. When full, evict the **least recently used** key. Use a dict that maps key → node, plus a doubly linked list with a sentinel that keeps the recency order. Then verify it against `functools.lru_cache` semantics on a random workload, and add hit/miss statistics.

:::answer Full solution with explanation
```python
class _Node:
    __slots__ = ("key", "val", "prev", "next")
    def __init__(self, key=None, val=None):
        self.key, self.val = key, val
        self.prev = self.next = self

class LRUCache:
    def __init__(self, capacity):
        if capacity <= 0:
            raise ValueError("capacity must be positive")
        self.cap = capacity
        self.map = {}
        self.root = _Node()
        self.hits = self.misses = 0

    def _unlink(self, node):
        node.prev.next = node.next
        node.next.prev = node.prev

    def _push_front(self, node):
        node.prev, node.next = self.root, self.root.next
        self.root.next.prev = node
        self.root.next = node

    def get(self, key, default=None):
        node = self.map.get(key)
        if node is None:
            self.misses += 1
            return default
        self.hits += 1
        self._unlink(node)
        self._push_front(node)
        return node.val

    def put(self, key, val):
        node = self.map.get(key)
        if node is not None:
            node.val = val
            self._unlink(node)
            self._push_front(node)
            return
        if len(self.map) == self.cap:
            lru = self.root.prev
            self._unlink(lru)
            del self.map[lru.key]
        node = _Node(key, val)
        self.map[key] = node
        self._push_front(node)

    def keys_mru_to_lru(self):
        out, cur = [], self.root.next
        while cur is not self.root:
            out.append(cur.key)
            cur = cur.next
        return out

c = LRUCache(2)
c.put("a", 1); c.put("b", 2)
c.get("a")
c.put("c", 3)
print(c.keys_mru_to_lru(), c.get("b"), c.get("a"))

import random
from collections import OrderedDict
random.seed(1)
mine, ref = LRUCache(50), OrderedDict()
for _ in range(20_000):
    k = random.randint(0, 120)
    if random.random() < 0.5:
        mine.put(k, k * k)
        ref[k] = k * k
        ref.move_to_end(k)
        if len(ref) > 50:
            ref.popitem(last=False)
    else:
        expected = ref.get(k)
        if expected is not None:
            ref.move_to_end(k)
        assert mine.get(k) == expected
print("agrees with OrderedDict reference;", f"hit rate {mine.hits / (mine.hits + mine.misses):.2%}")
```

- **L1–L5** A node with `__slots__` (smaller and faster, Module 17). A fresh node points to itself, which is what the circular sentinel needs.
- **L12** `map`: key → node, for O(1) lookup.
- **L13** The sentinel. `root.next` is the most recently used node and `root.prev` the least recently used.
- **L16–L18** Unlinking is O(1): the neighbours point past the node.
- **L20–L23** Insert right after the sentinel, i.e. at the "most recent" position. Four pointer writes.
- **L25–L33** `get`: on a hit, move the node to the front. This "touch" is what makes the cache *least recently used* rather than first-in-first-out.
- **L35–L41** `put` on an existing key updates the value and touches the node.
- **L42–L45** When full, the victim is `root.prev`, the least recently used node. Unlink it **and** delete it from the dict. Forgetting the dict entry leaks memory.
- **L46–L48** Create the new node, register it in the dict, and put it at the front.
- **L57–L61** The demo: after `get("a")`, "b" is the least recently used, so putting "c" evicts "b". `get("b")` returns None.
- **L63–L80** A **differential test**: a random workload runs against a trusted reference implementation (an `OrderedDict` with `move_to_end`). Every `get` must agree. This is a powerful testing technique for data structures (Module 15).
:::

## Challenge problems

**Challenge 1: Merge k sorted lists with a heap.** Merge `[[1,4,7],[2,5,8],[0,3,6,9]]` into one sorted list in O(N log k). Compare with `heapq.merge`.

:::answer Solution
```python
import heapq

def merge_k(lists):
    heap = [(lst[0], i, 0) for i, lst in enumerate(lists) if lst]
    heapq.heapify(heap)
    out = []
    while heap:
        val, i, j = heapq.heappop(heap)
        out.append(val)
        if j + 1 < len(lists[i]):
            heapq.heappush(heap, (lists[i][j + 1], i, j + 1))
    return out

data = [[1, 4, 7], [2, 5, 8], [0, 3, 6, 9]]
print(merge_k(data), list(heapq.merge(*data)))
```
- **L4** Seed the heap with the first element of each non-empty list. Each tuple carries (value, list index, position). The list index also breaks ties without comparing anything else.
- **L5** Heapify in O(k).
- **L8–L9** Pop the global minimum (O(log k)) and output it.
- **L10–L11** Push that list's next element. The heap never holds more than k entries, so N total pops and pushes cost O(N log k).
- **L15** `heapq.merge` does the same lazily, as a generator. That is ideal for merging huge sorted files that don't fit in memory (external sorting).
:::

**Challenge 2: Min-stack.** Design a stack that supports `push`, `pop`, `top` and `get_min`, all in O(1).

:::answer Solution
```python
class MinStack:
    def __init__(self):
        self.items = []

    def push(self, x):
        current_min = x if not self.items else min(x, self.items[-1][1])
        self.items.append((x, current_min))

    def pop(self):
        return self.items.pop()[0]

    def top(self):
        return self.items[-1][0]

    def get_min(self):
        return self.items[-1][1]

s = MinStack()
for x in [5, 2, 7, 1, 3]:
    s.push(x)
print(s.get_min(), s.pop(), s.pop(), s.get_min(), s.top())
```
- **L3** Each stack entry is a pair: (value, minimum of the stack up to and including this entry).
- **L6** The new minimum is the smaller of x and the previous minimum, computed in O(1).
- **L7** Push the pair.
- **L10** Popping removes the pair. The previous entry still remembers the minimum as it was before, so nothing needs recomputing.
- **L16** Reading the minimum is O(1): it is stored on top. The trade-off is 2× memory, a classic space-for-time exchange.
:::

**Challenge 3: Largest rectangle in a histogram.** Given bar heights `[2,1,5,6,2,3]`, find the area of the largest rectangle in O(n) using a monotonic stack. (Answer: 10.)

:::answer Solution
```python
def largest_rectangle(heights):
    stack = []
    best = 0
    for i, h in enumerate(heights + [0]):
        start = i
        while stack and stack[-1][1] > h:
            idx, height = stack.pop()
            best = max(best, height * (i - idx))
            start = idx
        stack.append((start, h))
    return best

print(largest_rectangle([2, 1, 5, 6, 2, 3]), largest_rectangle([2, 4]), largest_rectangle([]))
```
- **L2** The stack holds (start index, height) pairs with increasing heights.
- **L4** Appending a sentinel bar of height 0 forces every remaining bar to be popped at the end. It replaces a separate cleanup loop.
- **L5** By default, the new bar starts at its own index.
- **L6–L9** While the top bar is taller than h, it cannot extend further right, so its maximal rectangle ends at i − 1. Its width is `i - idx`. The new, shorter bar can extend **left** to where the popped bar started (L9).
- **L10** Push the current bar with the earliest start it can reach.
- Each bar is pushed and popped once, so the whole algorithm is O(n). For `[2,1,5,6,2,3]`, the best is the bars 5 and 6 at height 5: 5 × 2 = 10.
:::

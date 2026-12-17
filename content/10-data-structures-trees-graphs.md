---
title: Classic Data Structures II: Trees, Tries, Graphs, Union-Find
part: Part II · Core Data Structures & Memory (Intermediate)
focus: ★★★ Core focus
time: 12 h
summary: Binary trees and the four traversals (recursive and iterative), binary search trees and why balance matters, tries for prefix search, graph representations, BFS, DFS, topological sort, Dijkstra's shortest paths, and the disjoint-set union with path compression.
---

Linear structures arrange data in a line. **Trees** arrange it in a hierarchy, and **graphs** in arbitrary networks. Molecules, crystal neighbour lists, file systems, parse trees, dependency graphs and social networks are all trees or graphs. This module gives you the core algorithms on them.

## 10.1 Binary trees and traversals

A **binary tree** node has a value and up to two children. Terminology: **root**, **leaf** (no children), **depth** (the distance from the root), **height** (the longest path down to a leaf).

```python viz
class TreeNode:
    def __init__(self, val, left=None, right=None):
        self.val, self.left, self.right = val, left, right

root = TreeNode(1, TreeNode(2, TreeNode(4), TreeNode(5)), TreeNode(3))
print(root.left.right.val)
```

The four standard traversals, for the tree `1(2(4,5),3)`:

| Traversal | Order | Result | Typical use |
|---|---|---|---|
| pre-order | node, left, right | 1 2 4 5 3 | copy/serialise a tree |
| in-order | left, node, right | 4 2 5 1 3 | sorted output of a BST |
| post-order | left, right, node | 4 5 2 3 1 | delete or free a tree, evaluate expressions |
| level-order (BFS) | by depth | 1 2 3 4 5 | shortest path, printing levels |

```python
from collections import deque

class TreeNode:
    def __init__(self, val, left=None, right=None):
        self.val, self.left, self.right = val, left, right

def preorder(n):
    return [n.val] + preorder(n.left) + preorder(n.right) if n else []

def inorder(n):
    return inorder(n.left) + [n.val] + inorder(n.right) if n else []

def postorder(n):
    return postorder(n.left) + postorder(n.right) + [n.val] if n else []

def level_order(root):
    out, q = [], deque([root] if root else [])
    while q:
        level = []
        for _ in range(len(q)):         # process exactly one level
            n = q.popleft()
            level.append(n.val)
            q.extend(c for c in (n.left, n.right) if c)
        out.append(level)
    return out

root = TreeNode(1, TreeNode(2, TreeNode(4), TreeNode(5)), TreeNode(3))
print(preorder(root), inorder(root), postorder(root), level_order(root))
```

**Iterative in-order traversal** with an explicit stack avoids the recursion limit on deep trees (Module 4):

```python
class TreeNode:
    def __init__(self, val, left=None, right=None):
        self.val, self.left, self.right = val, left, right

def inorder_iter(root):
    out, stack, cur = [], [], root
    while stack or cur:
        while cur:                 # go as far left as possible
            stack.append(cur)
            cur = cur.left
        cur = stack.pop()          # visit
        out.append(cur.val)
        cur = cur.right            # then the right subtree
    return out

root = TreeNode(1, TreeNode(2, TreeNode(4), TreeNode(5)), TreeNode(3))
print(inorder_iter(root))
```

:::quiz single
What is the post-order traversal of the tree `A(B(D, E), C)`?
- [ ] A B D E C
- [ ] D B E A C
- [x] D E B C A
- [ ] A B C D E
> Post-order visits left, right, then the node: D, E, then B, then C, and finally A.
:::

:::quiz multi
Which statements are true?
- [x] Level-order traversal uses a queue
- [x] Iterative DFS-style traversals use a stack
- [ ] In-order traversal of any binary tree yields sorted values
- [x] A tree with n nodes has n − 1 edges
> In-order gives sorted output only for a **binary search tree**. Every node except the root has exactly one parent edge.
:::

## 10.2 Binary search trees and balance

A **BST** keeps this invariant: everything in a node's left subtree is < the node, and everything in its right subtree is > the node. Search, insert and delete walk one root-to-leaf path, so they cost **O(h)**, where h is the height.

```python
class BST:
    class _N:
        __slots__ = ("key", "left", "right")
        def __init__(self, key):
            self.key, self.left, self.right = key, None, None

    def __init__(self):
        self.root = None

    def insert(self, key):
        if self.root is None:
            self.root = self._N(key); return
        n = self.root
        while True:
            if key < n.key:
                if n.left is None: n.left = self._N(key); return
                n = n.left
            elif key > n.key:
                if n.right is None: n.right = self._N(key); return
                n = n.right
            else:
                return                       # no duplicates

    def __contains__(self, key):
        n = self.root
        while n:
            if key == n.key: return True
            n = n.left if key < n.key else n.right
        return False

    def height(self):
        def h(n): return 0 if n is None else 1 + max(h(n.left), h(n.right))
        return h(self.root)

import random
balanced, degenerate = BST(), BST()
keys = list(range(1, 512))
random.seed(0)
for k in random.sample(keys, len(keys)):
    balanced.insert(k)
for k in keys[:400]:
    degenerate.insert(k)                     # sorted inserts -> a linked list!
print("random order height:", balanced.height(), "  sorted order height:", degenerate.height())
print(256 in balanced, 1000 in balanced)
```

Inserting **sorted** data produces a degenerate tree with height n, so every operation becomes O(n). **Self-balancing trees** (AVL, red-black, B-trees) restructure themselves with **rotations** to guarantee h = O(log n). Python has no built-in balanced tree. Common substitutes are a dict for lookup, `bisect` on a sorted list, `heapq`, or the third-party `sortedcontainers.SortedList`.

:::deep B-trees: balanced trees for disks and databases
Databases (SQLite, PostgreSQL) and file systems use **B-trees**: nodes with hundreds of children, sized to one disk or memory page. Height stays tiny (3–4 levels for billions of keys), so a lookup touches only a few pages. Cache-awareness matters as much as big-O.
:::

:::quiz single
Inserting the keys 1, 2, 3, …, n in order into a plain (unbalanced) BST produces height…
- [ ] O(log n)
- [x] n
- [ ] √n
- [ ] 1
> Each new key is larger than all the others, so it always goes right. The tree degenerates into a linked list.
:::

## 10.3 Tries (prefix trees)

A **trie** stores strings character by character. Lookup and prefix queries cost O(L), where L is the key length, independent of how many words are stored. Typical uses are autocomplete, spell-checkers, IP routing and tokenisers.

```python
class Trie:
    def __init__(self):
        self.root = {}
        self.END = "$"

    def insert(self, word):
        node = self.root
        for ch in word:
            node = node.setdefault(ch, {})
        node[self.END] = True

    def _walk(self, prefix):
        node = self.root
        for ch in prefix:
            if ch not in node:
                return None
            node = node[ch]
        return node

    def contains(self, word):
        node = self._walk(word)
        return bool(node) and self.END in node

    def complete(self, prefix, limit=10):
        node, out = self._walk(prefix), []
        def dfs(n, path):
            if len(out) >= limit: return
            if self.END in n: out.append(prefix + path)
            for ch in sorted(k for k in n if k != self.END):
                dfs(n[ch], path + ch)
        if node is not None:
            dfs(node, "")
        return out

t = Trie()
for w in ["graphene", "graphite", "graph", "grain", "gram", "silicon"]:
    t.insert(w)
print(t.contains("graph"), t.contains("gra"), t.complete("gra"), t.complete("x"))
```

:::quiz single
What is the time complexity of checking whether a word of length L is in a trie that holds n words?
- [x] O(L)
- [ ] O(log n)
- [ ] O(n)
- [ ] O(n·L)
> We follow one edge per character. The number of stored words doesn't matter.
:::

## 10.4 Graphs: representation

A graph G = (V, E) has vertices and edges, which may be directed or undirected, weighted or unweighted.

| Representation | Memory | Edge test (u,v) | Iterate over neighbours | Best for |
|---|---|---|---|---|
| adjacency **matrix** | O(V²) | O(1) | O(V) | dense graphs, linear algebra |
| adjacency **list** (dict of lists/sets) | O(V + E) | O(deg) / O(1) with sets | O(deg) | sparse graphs (most real ones) |
| edge list | O(E) | O(E) | O(E) | input/output, Kruskal's algorithm |

```python
from collections import defaultdict
edges = [("A", "B"), ("A", "C"), ("B", "D"), ("C", "D"), ("D", "E")]
adj = defaultdict(set)
for u, v in edges:
    adj[u].add(v); adj[v].add(u)          # undirected
print({k: sorted(v) for k, v in sorted(adj.items())})
nodes = sorted(adj)
idx = {n: i for i, n in enumerate(nodes)}
matrix = [[0] * len(nodes) for _ in nodes]
for u, v in edges:
    matrix[idx[u]][idx[v]] = matrix[idx[v]][idx[u]] = 1
for n, row in zip(nodes, matrix):
    print(n, row)
```

:::quiz single
A crystal neighbour list for 10⁶ atoms, each with about 12 neighbours, should be stored as…
- [ ] a 10⁶ × 10⁶ adjacency matrix
- [x] an adjacency list (or a sparse matrix such as CSR)
- [ ] an edge list searched linearly for each query
- [ ] a trie
> A dense matrix would need 10¹² entries. An adjacency list needs about 12 × 10⁶ entries. Sparse CSR matrices (scipy.sparse) are the array form of an adjacency list.
:::

## 10.5 BFS and DFS

**Breadth-first search** explores level by level with a queue, and finds **shortest paths in unweighted graphs**. **Depth-first search** goes deep first, with a stack or recursion. It is used for connectivity, cycle detection, topological order and backtracking. Both are O(V + E).

```python
from collections import deque

def bfs_path(adj, start, goal):
    parent = {start: None}
    q = deque([start])
    while q:
        u = q.popleft()
        if u == goal:
            path = []
            while u is not None:
                path.append(u); u = parent[u]
            return path[::-1]
        for v in adj.get(u, ()):
            if v not in parent:           # `parent` doubles as the visited set
                parent[v] = u
                q.append(v)
    return None

def dfs_order(adj, start):
    seen, order, stack = set(), [], [start]
    while stack:
        u = stack.pop()
        if u in seen:
            continue
        seen.add(u); order.append(u)
        stack.extend(sorted(adj.get(u, ()), reverse=True))   # reversed so the smallest is popped first
    return order

adj = {"A": ["B", "C"], "B": ["D"], "C": ["D", "E"], "D": ["F"], "E": ["F"], "F": []}
print(bfs_path(adj, "A", "F"), dfs_order(adj, "A"))
```

**Grid BFS** (mazes, lattice distances):

```python
from collections import deque
grid = ["S.#.....",
        ".##.###.",
        "....#...",
        "#.#...#G"]
R, C = len(grid), len(grid[0])
start = next((r, c) for r in range(R) for c in range(C) if grid[r][c] == "S")
dist = {start: 0}
q = deque([start])
while q:
    r, c = q.popleft()
    for dr, dc in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nr, nc = r + dr, c + dc
        if 0 <= nr < R and 0 <= nc < C and grid[nr][nc] != "#" and (nr, nc) not in dist:
            dist[(nr, nc)] = dist[(r, c)] + 1
            q.append((nr, nc))
goal = next((r, c) for r in range(R) for c in range(C) if grid[r][c] == "G")
print("shortest path length:", dist.get(goal))
```

:::quiz multi
Which statements about BFS and DFS are true?
- [x] BFS finds the minimum number of edges from the source to every reachable vertex
- [x] Both run in O(V + E) with adjacency lists
- [ ] DFS finds shortest paths in unweighted graphs
- [x] Marking vertices as visited when they are *enqueued* (not when dequeued) prevents duplicate entries in the BFS queue
> DFS paths can be arbitrarily long. Marking at enqueue time keeps every vertex in the queue at most once.
:::

## 10.6 Topological sort and cycle detection

A **topological order** of a directed acyclic graph (DAG) lists every vertex before all the vertices it points to. Uses include build systems, task scheduling, course prerequisites and workflow engines. **Kahn's algorithm** repeatedly removes vertices that have no remaining incoming edges:

```python
from collections import deque

def topo_sort(graph):
    indeg = {u: 0 for u in graph}
    for u in graph:
        for v in graph[u]:
            indeg[v] = indeg.get(v, 0) + 1
    q = deque(sorted(u for u, d in indeg.items() if d == 0))
    order = []
    while q:
        u = q.popleft()
        order.append(u)
        for v in graph.get(u, ()):
            indeg[v] -= 1
            if indeg[v] == 0:
                q.append(v)
    if len(order) != len(indeg):
        raise ValueError("graph has a cycle")
    return order

workflow = {"relax": ["scf"], "scf": ["bands", "dos"], "bands": ["plot"], "dos": ["plot"], "plot": []}
print(topo_sort(workflow))
try:
    topo_sort({"a": ["b"], "b": ["a"]})
except ValueError as e:
    print(e)
```

The standard library has `graphlib.TopologicalSorter` (3.9+), which even supports parallel scheduling with `get_ready()` and `done()`.

:::quiz single
Kahn's algorithm reports a cycle when…
- [ ] the queue becomes empty at any point
- [x] it finishes having output fewer vertices than the graph contains
- [ ] some vertex has in-degree 2
- [ ] the graph is disconnected
> Vertices on a cycle never reach in-degree 0, so they are never output.
:::

## 10.7 Weighted shortest paths: Dijkstra

For **non-negative** edge weights, Dijkstra's algorithm finalises vertices in order of distance using a min-heap. The cost is O((V + E) log V).

```python
import heapq

def dijkstra(adj, src):
    dist = {src: 0}
    prev = {}
    pq = [(0, src)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, float("inf")):
            continue                        # a stale entry: a shorter path was already found
        for v, w in adj.get(u, ()):
            nd = d + w
            if nd < dist.get(v, float("inf")):
                dist[v], prev[v] = nd, u
                heapq.heappush(pq, (nd, v))
    return dist, prev

def path_to(prev, target):
    path = [target]
    while path[-1] in prev:
        path.append(prev[path[-1]])
    return path[::-1]

adj = {"A": [("B", 4), ("C", 1)], "C": [("B", 2), ("D", 7)], "B": [("D", 1)], "D": []}
dist, prev = dijkstra(adj, "A")
print(dist, path_to(prev, "D"))
```

Instead of a "decrease-key" operation (which `heapq` lacks), we push duplicates and **skip stale entries** (the `continue`). This is the standard Python idiom. For negative weights, use Bellman–Ford. For all pairs on dense graphs, use Floyd–Warshall. For a single target with a good heuristic, use A*.

:::quiz single
Why does Dijkstra's algorithm fail with negative edge weights?
- [ ] heapq cannot store negative numbers
- [x] It assumes a vertex's distance is final when popped, but a later negative edge could shorten it
- [ ] Negative weights create infinite loops in every graph
- [ ] It works fine with negative weights
> The greedy invariant "the popped distance is final" relies on non-negative weights.
:::

## 10.8 Union-Find (disjoint-set union)

Union-Find maintains a partition of elements into disjoint sets, with two operations: `find(x)` (which set?) and `union(a, b)` (merge two sets). With **path compression** and **union by size**, each operation costs O(α(n)) amortised, where α is the inverse Ackermann function (≤ 4 for any practical n).

```python
class DSU:
    def __init__(self, n):
        self.parent = list(range(n))
        self.size = [1] * n
        self.sets = n

    def find(self, x):
        root = x
        while self.parent[root] != root:
            root = self.parent[root]
        while self.parent[x] != root:          # path compression
            self.parent[x], x = root, self.parent[x]
        return root

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return False
        if self.size[ra] < self.size[rb]:      # union by size: attach small under large
            ra, rb = rb, ra
        self.parent[rb] = ra
        self.size[ra] += self.size[rb]
        self.sets -= 1
        return True

d = DSU(6)
for a, b in [(0, 1), (1, 2), (3, 4)]:
    d.union(a, b)
print(d.sets, d.find(2) == d.find(0), d.find(3) == d.find(5))
```

Uses include connected components, Kruskal's minimum spanning tree, percolation and cluster analysis (the Hoshen–Kopelman algorithm), and grouping atoms into molecules (this module's project).

:::quiz multi
Which statements about Union-Find with path compression and union by size are true?
- [x] Operations are nearly O(1) amortised
- [x] `union` returning False means the two elements were already connected, which detects cycles in an undirected graph
- [ ] It can efficiently split a set into two
- [x] It can count connected components incrementally as edges arrive
> DSU supports merging only. "Un-union" needs other structures, such as link-cut trees.
:::

## Practice exercises (auto-graded)

Write the code in the editor and press **▶ Run tests**. The tests run in your browser and report exactly which cases pass or fail. Your code is saved automatically.

:::exercise Tree height and balance
Nodes are tuples `(value, left, right)`, with `None` for empty. Write `height(t)` (an empty tree has height 0) and `is_balanced(t)` (at every node, the subtree heights differ by at most 1). It must run in O(n).
```python starter
def height(t):
    return 0

def is_balanced(t):
    return True
```
```python solution
def height(t):
    if t is None:
        return 0
    return 1 + max(height(t[1]), height(t[2]))

def is_balanced(t):
    def check(node):
        if node is None:
            return 0
        lh, rh = check(node[1]), check(node[2])
        if lh < 0 or rh < 0 or abs(lh - rh) > 1:
            return -1
        return 1 + max(lh, rh)
    return check(t) >= 0
```
```python tests
leaf = lambda v: (v, None, None)
t1 = (1, (2, leaf(4), None), leaf(3))
assert height(None) == 0 and height(t1) == 3
assert is_balanced(t1)
chain = (1, (2, (3, None, None), None), None)
assert not is_balanced(chain)
assert is_balanced(None)
```
:::

:::exercise Shortest path in a grid
Write `shortest(grid)`. `grid` is a list of strings with `S` (start), `G` (goal), `#` (wall) and `.` (free). Return the minimum number of 4-neighbour moves from S to G, or `-1` if G is unreachable. Use BFS.
```python starter
def shortest(grid):
    return -1
```
```python solution
from collections import deque

def shortest(grid):
    R, C = len(grid), len(grid[0])
    start = next((r, c) for r in range(R) for c in range(C) if grid[r][c] == "S")
    dist = {start: 0}
    q = deque([start])
    while q:
        r, c = q.popleft()
        if grid[r][c] == "G":
            return dist[(r, c)]
        for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
            if 0 <= nr < R and 0 <= nc < C and grid[nr][nc] != "#" and (nr, nc) not in dist:
                dist[(nr, nc)] = dist[(r, c)] + 1
                q.append((nr, nc))
    return -1
```
```python tests
assert shortest(["S.#", "..#", "#.G"]) == 4
assert shortest(["SG"]) == 1
assert shortest(["S#G"]) == -1
assert shortest(["S....", "####.", "G...."]) == 10
```
:::

## Module project: molecular graph analysis

**Goal.** Given atoms with coordinates, build the **bond graph** (two atoms are bonded if their distance < 1.2 × the sum of their covalent radii), then:

1. find the molecules (connected components) with Union-Find;
2. compute each molecule's chemical formula in Hill notation (C first, then H, then the rest alphabetically);
3. find the shortest bond path between two atoms with BFS;
4. detect whether each molecule contains a ring (a cycle).

Test it on a methane molecule plus a water molecule placed far apart.

:::answer Full solution with explanation
```python
import math
from collections import Counter, defaultdict, deque

RADIUS = {"H": 0.31, "C": 0.76, "O": 0.66, "N": 0.71}

class DSU:
    def __init__(self, n):
        self.p = list(range(n))
    def find(self, x):
        while self.p[x] != x:
            self.p[x] = self.p[self.p[x]]
            x = self.p[x]
        return x
    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra == rb:
            return False
        self.p[rb] = ra
        return True

def bond_graph(atoms, scale=1.2):
    adj = defaultdict(list)
    for i in range(len(atoms)):
        for j in range(i + 1, len(atoms)):
            (si, *ri), (sj, *rj) = atoms[i], atoms[j]
            if math.dist(ri, rj) < scale * (RADIUS[si] + RADIUS[sj]):
                adj[i].append(j)
                adj[j].append(i)
    return adj

def hill_formula(symbols):
    c = Counter(symbols)
    order = sorted(c, key=lambda el: (el != "C", el != "H", el) if "C" in c else (0, 0, el))
    return "".join(f"{el}{c[el] if c[el] > 1 else ''}" for el in order)

def analyse(atoms):
    adj = bond_graph(atoms)
    dsu = DSU(len(atoms))
    has_ring = defaultdict(bool)
    for u in adj:
        for v in adj[u]:
            if u < v and not dsu.union(u, v):
                has_ring[u] = True
    molecules = defaultdict(list)
    for i in range(len(atoms)):
        molecules[dsu.find(i)].append(i)
    ring_roots = {dsu.find(u) for u in has_ring}
    for root, members in molecules.items():
        print(hill_formula(atoms[i][0] for i in members), "atoms", members, "ring:", root in ring_roots)
    return adj

def shortest_bond_path(adj, a, b):
    prev, q = {a: None}, deque([a])
    while q:
        u = q.popleft()
        if u == b:
            path = []
            while u is not None:
                path.append(u); u = prev[u]
            return path[::-1]
        for v in adj[u]:
            if v not in prev:
                prev[v] = u; q.append(v)
    return None

atoms = [("C", 0, 0, 0), ("H", 0.63, 0.63, 0.63), ("H", -0.63, -0.63, 0.63),
         ("H", -0.63, 0.63, -0.63), ("H", 0.63, -0.63, -0.63),
         ("O", 10, 0, 0), ("H", 10.96, 0, 0), ("H", 9.76, 0.93, 0)]
adj = analyse(atoms)
print("path H1 -> H2:", shortest_bond_path(adj, 1, 2), " C -> O:", shortest_bond_path(adj, 0, 5))

ring = [("C", math.cos(k * math.pi / 3) * 1.39, math.sin(k * math.pi / 3) * 1.39, 0) for k in range(6)]
analyse(ring)
```

- **L4** Covalent radii in Å. A bond exists if the distance is under 1.2 × (rᵢ + rⱼ), a standard heuristic used by visualisers such as VMD and ASE.
- **L6–L18** A compact DSU. `find` uses *path halving* (L10): each node on the path is pointed to its grandparent, which gives nearly the same benefit as full compression in one pass. `union` returns False if the two atoms were already connected.
- **L21–L29** O(n²) pair loop, fine for small molecules. For 10⁵+ atoms, use a cell list or a k-d tree (`scipy.spatial.cKDTree`) to bring it to O(n). Star-unpacking splits the symbol from the coordinates, and `math.dist` is the Euclidean distance.
- **L31–L34** Hill notation: if carbon is present, C comes first, then H, then the others alphabetically. Without carbon, everything is alphabetical. The sort key is a tuple, and `False < True`, so `el != "C"` puts C first and `el != "H"` puts H second. A count of 1 is omitted.
- **L36–L43** We feed each undirected edge once (`u < v`) into the DSU. If an edge joins two atoms that are **already connected**, it closes a cycle. That is cycle detection for free.
- **L44–L46** Group the atoms by their root representative into molecules.
- **L47–L49** Map the ring flags to molecule roots and report each molecule's formula.
- **L52–L64** Standard BFS with parent pointers gives the fewest-bonds path. It returns `None` between different molecules (C → O).
- **L66–L70** The test system: CH₄ around the origin and H₂O 10 Å away. Expect `CH4 … ring: False` and `H2O … ring: False`, a 3-atom path H1→C→H2, and `None` for C→O.
- **L72–L73** A benzene-like ring of six carbons 1.39 Å apart is reported as `C6 … ring: True`. (Hydrogens are omitted to keep the example small.)
:::

## Challenge problems

**Challenge 1: Validate a BST.** Write `is_bst(root)` in O(n). Explain why checking only `left.val < node.val < right.val` at each node is wrong.

:::answer Solution
```python
class N:
    def __init__(self, v, l=None, r=None):
        self.val, self.left, self.right = v, l, r

def is_bst(node, lo=float("-inf"), hi=float("inf")):
    if node is None:
        return True
    if not lo < node.val < hi:
        return False
    return is_bst(node.left, lo, node.val) and is_bst(node.right, node.val, hi)

good = N(5, N(3, N(2), N(4)), N(8, N(7), N(9)))
sneaky = N(5, N(3, N(2), N(6)), N(8))
print(is_bst(good), is_bst(sneaky))
```
- **L5** Each call carries the open interval (lo, hi) that every value in this subtree must lie in.
- **L6–L7** An empty subtree is valid.
- **L8–L9** The node must respect **all** its ancestors' constraints, not just its parent's.
- **L10** Going left tightens the upper bound to the node's value. Going right tightens the lower bound. Each node is visited once, so the time is O(n).
- **L13** `sneaky` passes the naive parent–child test (6 > 3 locally), but 6 sits in the *left* subtree of 5, so it violates the BST property. Our interval check catches it: prints `True False`.
:::

**Challenge 2: Number of islands.** Count the connected groups of `1`s (4-neighbour connectivity) in a grid two ways: with an iterative DFS flood fill, and with Union-Find.

:::answer Solution
```python
grid = ["11000",
        "11011",
        "00100",
        "00011"]

def islands_dfs(g):
    R, C = len(g), len(g[0])
    seen, count = set(), 0
    for r in range(R):
        for c in range(C):
            if g[r][c] == "1" and (r, c) not in seen:
                count += 1
                stack = [(r, c)]
                seen.add((r, c))
                while stack:
                    y, x = stack.pop()
                    for ny, nx in ((y+1, x), (y-1, x), (y, x+1), (y, x-1)):
                        if 0 <= ny < R and 0 <= nx < C and g[ny][nx] == "1" and (ny, nx) not in seen:
                            seen.add((ny, nx))
                            stack.append((ny, nx))
    return count

def islands_dsu(g):
    R, C = len(g), len(g[0])
    parent = {(r, c): (r, c) for r in range(R) for c in range(C) if g[r][c] == "1"}
    def find(p):
        while parent[p] != p:
            parent[p] = parent[parent[p]]
            p = parent[p]
        return p
    for (r, c) in parent:
        for nb in ((r + 1, c), (r, c + 1)):
            if nb in parent:
                parent[find(nb)] = find((r, c))
    return len({find(p) for p in parent})

print(islands_dfs(grid), islands_dsu(grid))
```
- **L6–L21** DFS flood fill. Each new unvisited land cell starts an island (L11–L12). The explicit stack visits the whole island. Every cell is pushed at most once, so the time is O(R·C).
- **L13–L14** Mark cells as seen when they are **pushed**, not when popped, to avoid duplicate pushes.
- **L23–L35** The DSU version keeps a dict of parents over the land cells only. Each land cell is united with its right and down neighbours (that covers every edge exactly once). The island count is the number of distinct roots.
- **L37** Both print 4.
:::

**Challenge 3: Course schedule order.** Given `n = 4` courses and prerequisite pairs `[(1,0),(2,0),(3,1),(3,2)]` (to take 1 you need 0, and so on), return a valid order or `[]` if impossible. Use DFS with three colours instead of Kahn's algorithm.

:::answer Solution
```python
def find_order(n, prereqs):
    graph = [[] for _ in range(n)]
    for course, pre in prereqs:
        graph[pre].append(course)
    WHITE, GRAY, BLACK = 0, 1, 2
    color = [WHITE] * n
    order = []

    def visit(u):
        color[u] = GRAY
        for v in graph[u]:
            if color[v] == GRAY:
                return False
            if color[v] == WHITE and not visit(v):
                return False
        color[u] = BLACK
        order.append(u)
        return True

    for u in range(n):
        if color[u] == WHITE and not visit(u):
            return []
    return order[::-1]

print(find_order(4, [(1, 0), (2, 0), (3, 1), (3, 2)]), find_order(2, [(0, 1), (1, 0)]))
```
- **L2–L4** The edge pre → course means "pre must come before course".
- **L5–L6** Three colours: WHITE (unvisited), GRAY (on the current DFS path) and BLACK (fully explored).
- **L10** Entering u: mark it as on the path.
- **L12–L13** Meeting a GRAY vertex means we found a **back edge**, i.e. a cycle, so no order exists.
- **L14–L15** Recurse into unvisited vertices and propagate failure.
- **L16–L17** u is finished only after all its descendants. Appending it then produces a **reverse** topological order.
- **L23** Reversing gives a valid order, e.g. `[0, 2, 1, 3]`. The cyclic case returns `[]`.
:::

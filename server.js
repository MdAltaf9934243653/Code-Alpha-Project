const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const bodyParser = require('body-parser');
const { v4: uuidv4 } = require('uuid');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(cors());
app.use(bodyParser.json());
app.use(express.static('public'));

// In-memory stores (replace with DB for production)
const users = {}; // id->user
const projects = {}; // projectId -> { id, title, members:[], boards:[] }
const tasks = {}; // taskId -> {id, title, projectId, status, assignee, comments:[]}

// Basic REST endpoints
app.post('/api/projects', (req,res)=>{
  const id = uuidv4();
  const { title } = req.body;
  projects[id] = { id, title, members: [], boards: [] };
  res.json(projects[id]);
});

app.get('/api/projects', (req,res)=>{
  res.json(Object.values(projects));
});

app.post('/api/projects/:pid/tasks', (req,res)=>{
  const pid = req.params.pid;
  if(!projects[pid]) return res.status(404).json({error:'project not found'});
  const id = uuidv4();
  const { title, assignee } = req.body;
  tasks[id] = { id, title, projectId: pid, status: 'todo', assignee: assignee || null, comments: [] };
  // add to project's boards simple list
  projects[pid].boards.push(id);
  // notify via socket
  io.to(pid).emit('task:created', tasks[id]);
  res.json(tasks[id]);
});

app.put('/api/tasks/:id', (req,res)=>{
  const t = tasks[req.params.id];
  if(!t) return res.status(404).json({error:'task not found'});
  Object.assign(t, req.body);
  io.to(t.projectId).emit('task:updated', t);
  res.json(t);
});

app.post('/api/tasks/:id/comments', (req,res)=>{
  const t = tasks[req.params.id];
  if(!t) return res.status(404).json({error:'task not found'});
  const comment = { id: uuidv4(), text: req.body.text, author: req.body.author || 'anon', created: new Date().toISOString() };
  t.comments.push(comment);
  io.to(t.projectId).emit('task:comment', { taskId: t.id, comment });
  res.json(comment);
});

// Socket.io rooms per project for realtime updates
io.on('connection', (socket)=>{
  socket.on('joinProject', (projectId)=>{
    socket.join(projectId);
  });
  socket.on('leaveProject', (projectId)=>{
    socket.leave(projectId);
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, ()=>console.log(`Server running on ${PORT}`));
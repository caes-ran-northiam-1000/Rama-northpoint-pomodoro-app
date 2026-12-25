import { useState } from "react";
import type { FullState, Task } from "../api";
import { api } from "../api";

interface Props {
  data: FullState;
  onSelectTask: (task: string) => void;
  onRefresh: () => void;
}

export function TasksView({ data, onSelectTask, onRefresh }: Props) {
  const { tasks, task: currentTask } = data;
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    try {
      await api.addTask(newTaskTitle);
      setNewTaskTitle("");
      onRefresh();
    } catch (err) {
      console.error("Failed to add task:", err);
    }
  };

  const handleEdit = (task: Task) => {
    setEditingId(task.id);
    setEditTitle(task.title);
  };

  const handleSaveEdit = async (id: string) => {
    if (!editTitle.trim()) return;
    try {
      await api.updateTask(id, editTitle);
      setEditingId(null);
      setEditTitle("");
      onRefresh();
    } catch (err) {
      console.error("Failed to update task:", err);
    }
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditTitle("");
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteTask(id);
      onRefresh();
    } catch (err) {
      console.error("Failed to delete task:", err);
    }
  };

  const handleToggle = async (id: string) => {
    try {
      await api.toggleTask(id);
      onRefresh();
    } catch (err) {
      console.error("Failed to toggle task:", err);
    }
  };

  const handleSelect = (taskTitle: string) => {
    onSelectTask(taskTitle);
  };

  const activeTasks = tasks.filter((t) => !t.completed);
  const completedTasks = tasks.filter((t) => t.completed);

  return (
    <main className="panel">
      <h2 className="panel-title">Tasks</h2>

      <section className="card">
        <h3 className="card-title">Add new task</h3>
        <form className="task-form" onSubmit={handleAdd}>
          <input
            type="text"
            className="text-input"
            placeholder="What are you working on?"
            value={newTaskTitle}
            onChange={(e) => setNewTaskTitle(e.target.value)}
          />
          <button type="submit" className="btn primary" disabled={!newTaskTitle.trim()}>
            Add
          </button>
        </form>
      </section>

      {activeTasks.length > 0 && (
        <section className="card">
          <h3 className="card-title">Active tasks ({activeTasks.length})</h3>
          <ul className="task-list">
            {activeTasks.map((task) => (
              <li key={task.id} className={`task-item ${currentTask === task.title ? "selected" : ""}`}>
                {editingId === task.id ? (
                  <div className="task-edit">
                    <input
                      type="text"
                      className="text-input"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      autoFocus
                    />
                    <div className="task-edit-actions">
                      <button className="btn ghost" onClick={() => handleSaveEdit(task.id)}>
                        Save
                      </button>
                      <button className="btn ghost" onClick={handleCancelEdit}>
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="task-main">
                      <button
                        className="task-checkbox"
                        onClick={() => handleToggle(task.id)}
                        aria-label="Mark as complete"
                      />
                      <span className="task-title">{task.title}</span>
                    </div>
                    <div className="task-actions">
                      {currentTask !== task.title && (
                        <button
                          className="btn ghost small"
                          onClick={() => handleSelect(task.title)}
                          title="Select for focus session"
                        >
                          Focus
                        </button>
                      )}
                      <button
                        className="btn ghost small"
                        onClick={() => handleEdit(task)}
                        title="Edit task"
                      >
                        Edit
                      </button>
                      <button
                        className="btn ghost small danger"
                        onClick={() => handleDelete(task.id)}
                        title="Delete task"
                      >
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {completedTasks.length > 0 && (
        <section className="card">
          <h3 className="card-title">Completed ({completedTasks.length})</h3>
          <ul className="task-list completed">
            {completedTasks.map((task) => (
              <li key={task.id} className="task-item completed">
                <div className="task-main">
                  <button
                    className="task-checkbox checked"
                    onClick={() => handleToggle(task.id)}
                    aria-label="Mark as incomplete"
                  />
                  <span className="task-title">{task.title}</span>
                </div>
                <div className="task-actions">
                  <button
                    className="btn ghost small"
                    onClick={() => handleEdit(task)}
                    title="Edit task"
                  >
                    Edit
                  </button>
                  <button
                    className="btn ghost small danger"
                    onClick={() => handleDelete(task.id)}
                    title="Delete task"
                  >
                    Delete
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tasks.length === 0 && (
        <p className="small muted align-center">
          No tasks yet. Add one above to start tracking your work.
        </p>
      )}
    </main>
  );
}

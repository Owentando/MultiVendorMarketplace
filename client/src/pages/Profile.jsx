import { useState } from 'react'
import api, { errMsg } from '../services/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import { Notice } from '../components/ui.jsx'

export default function Profile() {
  const { user, refresh } = useAuth()
  const [name, setName] = useState(user.name)
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '')
  const [msg, setMsg] = useState({ kind: 'info', text: '' })

  const save = async (e) => {
    e.preventDefault()
    try {
      await api.put('/users/profile', { name, avatarUrl })
      await refresh()
      setMsg({ kind: 'ok', text: 'Profile saved.' })
    } catch (err) {
      setMsg({ kind: 'error', text: errMsg(err) })
    }
  }

  return (
    <div className="container narrow section">
      <form className="card form-stack" onSubmit={save}>
        <h1 className="h2">Your profile</h1>
        {avatarUrl && <img className="avatar" src={avatarUrl} alt="Your avatar" onError={(e) => (e.currentTarget.style.display = 'none')} />}
        <p className="muted">{user.email} - {user.role}</p>
        <label>Name<input required value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Avatar image address<input type="url" placeholder="https://..." value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} /></label>
        <Notice kind={msg.kind}>{msg.text}</Notice>
        <button className="btn btn-primary">Save changes</button>
      </form>
    </div>
  )
}

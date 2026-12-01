import { useEffect, useRef, useState } from 'react'
import { taskSchema } from '../schemas/taskSchema.js'
import Icon from './Icon.jsx'
import './TaskForm.css'

const emptyTask = {
  title: '',
  description: '',
  category: '',
  priority: 'Medium',
  status: 'To do',
  dueDate: '',
}
const acceptedImages = new Map([
  ['jpg', 'image/jpeg'],
  ['jpeg', 'image/jpeg'],
  ['png', 'image/png'],
  ['webp', 'image/webp'],
])
const maxImageBytes = 5 * 1024 * 1024

function TaskForm({ onTaskCreated, onCancel }) {
  const [values, setValues] = useState(emptyTask)
  const [errors, setErrors] = useState({})
  const [success, setSuccess] = useState('')
  const [requestError, setRequestError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [selectedFiles, setSelectedFiles] = useState([])
  const [fileError, setFileError] = useState('')
  const previewUrls = useRef(new Set())

  useEffect(() => {
    const activePreviewUrls = previewUrls.current
    return () => {
      activePreviewUrls.forEach((url) => URL.revokeObjectURL(url))
      activePreviewUrls.clear()
    }
  }, [])

  const releasePreview = (url) => {
    if (previewUrls.current.delete(url)) URL.revokeObjectURL(url)
  }

  const updateField = (event) => {
    const { name, value } = event.target
    setValues((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: undefined }))
    setSuccess('')
    setRequestError('')
  }

  const handleFilesSelected = (event) => {
    const incoming = Array.from(event.target.files || [])
    event.target.value = ''
    setFileError('')

    if (selectedFiles.length + incoming.length > 5) {
      setFileError('A task can have at most 5 attachments.')
      return
    }

    const invalidFile = incoming.find((file) => {
      const extension = file.name.split('.').pop()?.toLowerCase()
      return (
        file.size > maxImageBytes ||
        !extension ||
        acceptedImages.get(extension) !== file.type
      )
    })
    if (invalidFile) {
      setFileError(
        invalidFile.size > maxImageBytes
          ? `${invalidFile.name} is larger than 5 MB.`
          : `${invalidFile.name} is not a supported JPEG, PNG, or WebP image.`,
      )
      return
    }

    const newSelections = incoming.map((file) => {
      const previewUrl = URL.createObjectURL(file)
      previewUrls.current.add(previewUrl)
      return { file, previewUrl }
    })
    setSelectedFiles((current) => [...current, ...newSelections])
  }

  const removeSelectedFile = (fileToRemove) => {
    const selection = selectedFiles.find(({ file }) => file === fileToRemove)
    if (selection) releasePreview(selection.previewUrl)
    setSelectedFiles((current) => current.filter(({ file }) => file !== fileToRemove))
    setFileError('')
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    const result = taskSchema.safeParse(values)
    if (!result.success) {
      const nextErrors = {}
      result.error.issues.forEach((issue) => {
        const field = issue.path[0]
        if (field && !nextErrors[field]) nextErrors[field] = issue.message
      })
      setErrors(nextErrors)
      setSuccess('')
      return
    }

    setIsSubmitting(true)
    setRequestError('')
    try {
      const outcome = await onTaskCreated(
        result.data,
        selectedFiles.map(({ file }) => file),
      )
      setValues(emptyTask)
      setErrors({})
      selectedFiles.forEach(({ previewUrl }) => releasePreview(previewUrl))
      setSelectedFiles([])
      setSuccess(
        selectedFiles.length && !outcome?.attachmentError
          ? 'Your task and attachments have been added to the workspace.'
          : 'Your task has been added to the workspace.',
      )
      setRequestError(outcome?.attachmentError || '')
    } catch (error) {
      setRequestError(error.message || 'The task could not be saved.')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <section className="task-form-card" aria-labelledby="task-form-title">
      <div className="task-form-heading">
        <div>
          <p className="eyebrow">NEW TASK</p>
          <h2 id="task-form-title">Create a task</h2>
          <p>Give your team a clear next step.</p>
        </div>
        <button type="button" className="form-close-button" onClick={onCancel} aria-label="Close task form">
          <Icon name="close" size={18} />
        </button>
      </div>
      <form className="task-form" onSubmit={handleSubmit} noValidate>
        <div className="form-field form-field-wide">
          <label htmlFor="task-title">Task title</label>
          <input
            id="task-title"
            name="title"
            value={values.title}
            onChange={updateField}
            maxLength={80}
            placeholder="e.g. Plan the product launch"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? 'task-title-error' : undefined}
          />
          {errors.title && <span className="field-error" id="task-title-error">{errors.title}</span>}
        </div>
        <div className="form-field form-field-wide">
          <label htmlFor="task-description">Description</label>
          <textarea
            id="task-description"
            name="description"
            value={values.description}
            onChange={updateField}
            maxLength={500}
            rows={3}
            placeholder="Add a few details to help your team get started..."
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? 'task-description-error' : undefined}
          />
          {errors.description && <span className="field-error" id="task-description-error">{errors.description}</span>}
        </div>
        <div className="form-field">
          <label htmlFor="task-category">Category</label>
          <select
            id="task-category"
            name="category"
            value={values.category}
            onChange={updateField}
            aria-invalid={Boolean(errors.category)}
            aria-describedby={errors.category ? 'task-category-error' : undefined}
          >
            <option value="">Select category</option>
            <option value="Product">Product</option>
            <option value="Design">Design</option>
            <option value="Engineering">Engineering</option>
            <option value="Marketing">Marketing</option>
            <option value="Operations">Operations</option>
          </select>
          {errors.category && <span className="field-error" id="task-category-error">{errors.category}</span>}
        </div>
        <div className="form-field">
          <label htmlFor="task-due-date">Due date</label>
          <input
            id="task-due-date"
            name="dueDate"
            type="date"
            value={values.dueDate}
            onChange={updateField}
            aria-invalid={Boolean(errors.dueDate)}
            aria-describedby={errors.dueDate ? 'task-due-date-error' : undefined}
          />
          {errors.dueDate && <span className="field-error" id="task-due-date-error">{errors.dueDate}</span>}
        </div>
        <div className="form-field">
          <label htmlFor="task-priority">Priority</label>
          <select
            id="task-priority"
            name="priority"
            value={values.priority}
            onChange={updateField}
            aria-invalid={Boolean(errors.priority)}
            aria-describedby={errors.priority ? 'task-priority-error' : undefined}
          >
            <option value="Low">Low</option>
            <option value="Medium">Medium</option>
            <option value="High">High</option>
          </select>
          {errors.priority && <span className="field-error" id="task-priority-error">{errors.priority}</span>}
        </div>
        <div className="form-field">
          <label htmlFor="task-status">Status</label>
          <select
            id="task-status"
            name="status"
            value={values.status}
            onChange={updateField}
            aria-invalid={Boolean(errors.status)}
            aria-describedby={errors.status ? 'task-status-error' : undefined}
          >
            <option value="To do">To do</option>
            <option value="In progress">In progress</option>
            <option value="Completed">Completed</option>
          </select>
          {errors.status && <span className="field-error" id="task-status-error">{errors.status}</span>}
        </div>
        <div className="form-field form-field-wide">
          <label htmlFor="task-attachments">Image attachments</label>
          <input
            id="task-attachments"
            type="file"
            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
            multiple
            onChange={handleFilesSelected}
            disabled={isSubmitting}
            aria-describedby={fileError ? 'task-attachments-error' : 'task-attachments-help'}
          />
          <small id="task-attachments-help">JPEG, PNG, or WebP · up to 5 images · 5 MB each</small>
          {fileError && <span className="field-error" id="task-attachments-error" role="alert">{fileError}</span>}
          {selectedFiles.length > 0 && (
            <div className="selected-attachment-list" aria-label="Selected image previews">
              {selectedFiles.map(({ file, previewUrl }) => (
                <div className="selected-attachment" key={`${file.name}-${file.lastModified}-${file.size}`}>
                  <img src={previewUrl} alt={`Preview of ${file.name}`} />
                  <span title={file.name}>{file.name}</span>
                  <button
                    type="button"
                    className="selected-attachment-remove"
                    onClick={() => removeSelectedFile(file)}
                    disabled={isSubmitting}
                    aria-label={`Remove ${file.name}`}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="form-actions form-field-wide">
          <p className="form-feedback" role="status">{success}</p>
          {requestError && <p className="field-error form-field-wide" role="alert">{requestError}</p>}
          <button type="button" className="secondary-button" onClick={onCancel}>Cancel</button>
          <button type="submit" className="primary-button" disabled={isSubmitting}>
            {isSubmitting ? 'Saving…' : 'Create task'}
          </button>
        </div>
      </form>
    </section>
  )
}

export default TaskForm

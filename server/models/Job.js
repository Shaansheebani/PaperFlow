import mongoose from 'mongoose';

const jobSchema = new mongoose.Schema({
  operation: { type: String, required: true },
  fileNames: [String],
  createdAt: { type: Date, default: Date.now }
});

export default mongoose.model('Job', jobSchema);

import * as communityFeedbackService from '../services/communityFeedbackService.js'

export async function create(req, res) {
  res.status(201).json({ data: await communityFeedbackService.createCommunityFeedback(req.body, req) })
}

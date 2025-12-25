import React, { useEffect, useState, useRef, useCallback } from 'react';
import { Card, Form, Button, message, Spin, Alert } from 'antd';
import { useParams, useNavigate } from 'react-router-dom';
import { get, post } from '../../utils/request';
import QuestionItem from './QuestionItem';
import './Fill.css';

interface Question {
  id: number;
  text: string;
  type: string;
  options?: string[];
  required?: boolean;
  dimension_id?: number;
  dimension_name?: string;
  branch_rules?: any[];
  sub_questionnaires?: any[];
  parent_id?: number;
  level?: number;
}

interface Questionnaire {
  id: number;
  title: string;
  description?: string;
  questions: Question[];
  dimensions?: any[];
}

interface Answer {
  question_id: number;
  answer: any;
}

const Fill: React.FC = () => {
  const { access_code } = useParams<{ access_code: string }>();
  const navigate = useNavigate();
  const [form] = Form.useForm();
  
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [questionnaire, setQuestionnaire] = useState<Questionnaire | null>(null);
  const [rootQuestions, setRootQuestions] = useState<Question[]>([]);
  const [answers, setAnswers] = useState<Record<number, any>>({});
  const [errors, setErrors] = useState<Record<number, string>>({});
  const [subQuestionnaires, setSubQuestionnaires] = useState<Record<number, Questionnaire>>({});

  // 简化的问卷加载逻辑
  const loadQuestionnaire = useCallback(async () => {
    if (!access_code) return;
    
    setLoading(true);
    try {
      const response = await get(`/api/questionnaire/fill/${access_code}`);
      const data = response.data;
      
      setQuestionnaire(data);
      setRootQuestions(data.questions.filter((q: Question) => !q.parent_id));
      
      // 初始化答案
      const initialAnswers: Record<number, any> = {};
      data.questions.forEach((q: Question) => {
        if (q.type === 'multiple') {
          initialAnswers[q.id] = [];
        } else if (q.type === 'address') {
          initialAnswers[q.id] = [];
        } else {
          initialAnswers[q.id] = '';
        }
      });
      setAnswers(initialAnswers);
      
    } catch (error) {
      console.error('Failed to load questionnaire:', error);
      message.error('加载问卷失败，请检查访问码是否正确');
      navigate('/');
    } finally {
      setLoading(false);
    }
  }, [access_code, navigate]);

  // 处理答案变更
  const handleAnswerChange = useCallback(async (questionId: number, value: any) => {
    setAnswers(prev => ({ ...prev, [questionId]: value }));
    
    // 清除错误
    setErrors(prev => ({ ...prev, [questionId]: '' }));
    
    // 处理分支规则
    const question = questionnaire?.questions.find(q => q.id === questionId);
    if (!question || !question.branch_rules) return;
    
    // 清理之前的子问卷
    question.branch_rules.forEach(rule => {
      if (rule.sub_questionnaire_id && subQuestionnaires[rule.sub_questionnaire_id]) {
        setSubQuestionnaires(prev => {
          const updated = { ...prev };
          delete updated[rule.sub_questionnaire_id];
          return updated;
        });
      }
    });
    
    // 应用分支规则
    for (const rule of question.branch_rules) {
      const condition = rule.condition;
      let shouldShow = false;
      
      if (condition.type === 'equals') {
        shouldShow = value === condition.value;
      } else if (condition.type === 'contains') {
        shouldShow = Array.isArray(value) && value.includes(condition.value);
      }
      
      if (shouldShow && rule.sub_questionnaire_id) {
        try {
          const response = await get(`/api/questionnaire/${rule.sub_questionnaire_id}`);
          setSubQuestionnaires(prev => ({ ...prev, [rule.sub_questionnaire_id]: response.data }));
        } catch (error) {
          console.error('Failed to load sub questionnaire:', error);
        }
      }
    }
  }, [questionnaire, subQuestionnaires]);

  // 验证答案
  const validateAnswers = useCallback(() => {
    const newErrors: Record<number, string> = {};
    let hasError = false;
    
    if (!questionnaire) return false;
    
    const allQuestions = [
      ...questionnaire.questions,
      ...Object.values(subQuestionnaires).flatMap(q => q.questions)
    ];
    
    allQuestions.forEach(question => {
      const answer = answers[question.id];
      
      if (question.required && !answer) {
        newErrors[question.id] = '此题为必填项';
        hasError = true;
      } else if (question.type === 'multiple' && question.required && (!answer || answer.length === 0)) {
        newErrors[question.id] = '此题为必填项';
        hasError = true;
      } else if (question.type === 'text' && question.required && (!answer || answer.trim() === '')) {
        newErrors[question.id] = '此题为必填项';
        hasError = true;
      } else if (question.type === 'multiple' && answer && answer.includes('其他') && answer.length > 0) {
        // 检查是否有其他输入
        const hasOtherText = answer.some((opt: string) => opt.startsWith('其他:') && opt.length > 3);
        if (!hasOtherText) {
          newErrors[question.id] = '请填写其他内容';
          hasError = true;
        }
      }
    });
    
    setErrors(newErrors);
    return !hasError;
  }, [questionnaire, subQuestionnaires, answers]);

  // 提交问卷
  const handleSubmit = useCallback(async () => {
    if (!validateAnswers()) {
      message.error('请填写所有必填项');
      return;
    }
    
    setSubmitting(true);
    try {
      await post(`/api/questionnaire/${questionnaire?.id}/submit`, {
        answers: Object.entries(answers).map(([questionId, answer]) => ({
          question_id: parseInt(questionId),
          answer
        }))
      });
      
      message.success('提交成功！感谢您的参与');
      navigate('/');
    } catch (error) {
      console.error('Failed to submit questionnaire:', error);
      message.error('提交失败，请稍后重试');
    } finally {
      setSubmitting(false);
    }
  }, [questionnaire, answers, validateAnswers, navigate]);

  // 渲染题目
  const renderQuestions = useCallback((questions: Question[], parentIndex?: string) => {
    return questions.map((question, index) => {
      const displayIndex = parentIndex ? `${parentIndex}.${index + 1}` : `${index + 1}`;
      const subQuestions = Object.values(subQuestionnaires)
        .flatMap(q => q.questions)
        .filter(q => q.parent_id === question.id);
      
      return (
        <div key={question.id}>
          <QuestionItem
            question={question}
            index={displayIndex}
            value={answers[question.id]}
            onChange={(value) => handleAnswerChange(question.id, value)}
            error={errors[question.id]}
          />
          {subQuestions.length > 0 && (
            <div style={{ marginLeft: 24, marginTop: 16 }}>
              {renderQuestions(subQuestions, displayIndex)}
            </div>
          )}
        </div>
      );
    });
  }, [answers, errors, subQuestionnaires, handleAnswerChange]);

  // 初始化加载
  useEffect(() => {
    loadQuestionnaire();
  }, [loadQuestionnaire]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <Spin size="large" tip="加载问卷中..." />
      </div>
    );
  }

  if (!questionnaire) {
    return (
      <div style={{ padding: '24px', textAlign: 'center' }}>
        <Alert message="问卷不存在或访问码错误" type="error" />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 800, margin: '0 auto', padding: '24px' }}>
      <Card>
        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <h1>{questionnaire.title}</h1>
          {questionnaire.description && (
            <p style={{ color: '#666', marginTop: 8 }}>{questionnaire.description}</p>
          )}
        </div>
        
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
        >
          {renderQuestions(rootQuestions)}
          
          <div style={{ textAlign: 'center', marginTop: 32 }}>
            <Button
              type="primary"
              size="large"
              htmlType="submit"
              loading={submitting}
              style={{ minWidth: 120 }}
            >
              提交问卷
            </Button>
          </div>
        </Form>
      </Card>
    </div>
  );
};

export default Fill;
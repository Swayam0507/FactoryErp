'use client';

import { useEffect, useState, useCallback } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useActiveFactory } from '@/hooks/useActiveFactory';
import { toast } from 'sonner';

interface WhatsAppSettings {
  whatsapp_enabled: boolean;
  whatsapp_phone_id: string;
  whatsapp_token: string;
}

export function useWhatsApp() {
  const supabase = createClient();
  const { activeFactory, loading } = useActiveFactory();
  const enabled = activeFactory?.whatsapp_enabled ?? false;
  const loaded = !loading;

  const openClickToChat = useCallback((payload: {
    type: 'attendance' | 'advance' | 'salary';
    employeeName: string;
    mobileNumber: string;
    data: Record<string, string | number>;
  }) => {
    if (!payload.mobileNumber) {
      toast.error('No mobile number available');
      return;
    }

    let message = '';
    const { employeeName, data } = payload;
    const baseFactory = activeFactory?.factory_name || '';
    const factoryName = baseFactory ? `${baseFactory} by Vaghani Group` : 'Vaghani Group';

    if (payload.type === 'attendance') {
      message = `Hello ${employeeName},\n\nYour attendance has been recorded.\nToday's Attendance: ${data.todayAttendance}\nTotal Monthly: ${data.monthlyAttendance}\n\nCurrent Salary: Rs. ${data.currentSalary}\nAdvances: Rs. ${data.advance}\n*Net Payable: Rs. ${data.payable}*\n\nMarked by: ${data.adminName || 'Admin'}\n\nThank you,\n${factoryName}`;
    } else if (payload.type === 'advance') {
      message = `Hello ${employeeName},\n\nAn advance payment of Rs. ${data.amount} has been recorded.\nMode: ${data.mode}\nReason: ${data.reason}\n\nThank you,\n${factoryName}`;
    } else if (payload.type === 'salary') {
      message = `Hello ${employeeName},\n\nYour Salary for ${data.month} ${data.year} has been generated.\n\nAttendance: ${data.attendanceCount}\nGross Salary: Rs. ${data.grossSalary}\nAdvances Deducted: Rs. ${data.advances}\n*Net Final Salary: Rs. ${data.netSalary}*\n\nThank you,\n${factoryName}`;
    }

    // Format number for wa.me (remove spaces/pluses, ensure country code)
    let phone = payload.mobileNumber.replace(/\D/g, '');
    if (phone.length === 10) phone = '91' + phone; // Default to India if 10 digits

    const url = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank');
  }, [activeFactory]);

  const sendNotification = useCallback(async (payload: {
    type: 'attendance' | 'advance' | 'salary';
    employeeName: string;
    mobileNumber: string;
    data: Record<string, string | number>;
  }, showToast = true): Promise<boolean> => {
    if (!payload.mobileNumber) {
      if (showToast) toast.error('No mobile number available');
      return false;
    }
    
    if (!enabled) {
      openClickToChat(payload);
      return true;
    }

    try {
      const res = await fetch('/api/whatsapp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          factoryName: activeFactory?.factory_name || '',
          factoryId: activeFactory?.id
        }),
      });
      if (res.ok) {
        if (showToast) toast.success(`WhatsApp sent to ${payload.employeeName}`);
        return true;
      } else {
        if (showToast) toast.info(`Meta API failed, falling back to Click-to-Chat...`);
        openClickToChat(payload);
        await supabase.from('notifications').insert({
          type: 'alert',
          title: 'WhatsApp Delivery Failed',
          message: `Could not send message to ${payload.employeeName}. Fell back to manual click-to-chat.`,
          target_role: 'all'
        });
        return true;
      }
    } catch {
      if (showToast) toast.info('WhatsApp send failed, falling back to Click-to-Chat...');
      openClickToChat(payload);
      await supabase.from('notifications').insert({
        type: 'alert',
        title: 'WhatsApp Delivery Failed',
        message: `Network error sending message to ${payload.employeeName}. Fell back to manual click-to-chat.`,
        target_role: 'all'
      });
      return true;
    }
  }, [enabled, openClickToChat, supabase, activeFactory]);

  return { enabled, loaded, sendNotification, openClickToChat };
}
